import { countRows, selectRows } from './supabase.js';

const RANGE_DAYS = new Set([1, 7, 30, 90]);
const PAYMENT_EVENTS = [
  'payment.checkout_started',
  'payment.checkout_failed',
  'payment.succeeded',
  'payment.failed',
  'payment.refunded',
  'subscription.changed',
  'subscription.canceled',
];

export function normalizePaymentDays(value) {
  const days = Number(value);
  return RANGE_DAYS.has(days) ? days : 30;
}

export function paymentSince(days, now = new Date()) {
  return new Date(now.getTime() - normalizePaymentDays(days) * 24 * 60 * 60 * 1000).toISOString();
}

export function revenueByCurrency(rows = []) {
  const totals = new Map();
  for (const row of rows) {
    const currency = String(row.currency || '').toLowerCase();
    if (!currency) continue;
    totals.set(currency, (totals.get(currency) || 0) + (Number(row.amount_minor_units) || 0));
  }
  return [...totals.entries()]
    .map(([currency, amountMinorUnits]) => ({ currency, amountMinorUnits }))
    .sort((a, b) => b.amountMinorUnits - a.amountMinorUnits || a.currency.localeCompare(b.currency));
}

export function publicParent(row) {
  if (!row) return null;
  return { id: row.id, name: row.name || 'Unnamed parent', role: row.role || 'parent' };
}

export async function getPaymentsOverview({ days = 30 } = {}) {
  const safeDays = normalizePaymentDays(days);
  const since = paymentSince(safeDays);
  const sinceQuery = encodeURIComponent(since);

  const [
    succeededPayments,
    pendingCheckouts,
    failedPayments,
    activeSubscriptions,
    pastDueSubscriptions,
    receiptsPending,
    confirmedZoomSessions,
    revenueRows,
    paymentRows,
    subscriptionRows,
    activityRows,
  ] = await Promise.all([
    countRows('payments', `status=eq.succeeded&created_at=gte.${sinceQuery}`),
    countRows('payments', `status=in.(creating,pending)&created_at=gte.${sinceQuery}`),
    countRows('payments', `status=in.(failed,expired,cancelled)&created_at=gte.${sinceQuery}`),
    countRows('subscriptions', 'status=in.(active,trialing)'),
    countRows('subscriptions', 'status=in.(past_due,unpaid,incomplete,incomplete_expired)'),
    countRows('payments', `status=eq.succeeded&receipt_status=in.(pending,failed)&created_at=gte.${sinceQuery}`),
    countRows('zoom_sessions', `status=eq.confirmed&start_at=gte.${sinceQuery}`),
    selectRows('payments', `select=amount_minor_units,currency&status=eq.succeeded&created_at=gte.${sinceQuery}&limit=1000`),
    selectRows('payments', `select=id,parent_user_id,plan,billing_period,amount_minor_units,currency,status,receipt_status,paid_at,created_at&created_at=gte.${sinceQuery}&order=created_at.desc&limit=20`),
    selectRows('subscriptions', `select=id,parent_user_id,plan,billing_period,currency,status,current_period_end,cancel_at_period_end,created_at,updated_at&order=created_at.desc&limit=20`),
    selectRows('activity_events', `select=id,occurred_at,event_type,actor_role,route,source,metadata&event_type=in.(${PAYMENT_EVENTS.join(',')})&occurred_at=gte.${sinceQuery}&order=occurred_at.desc&limit=30`),
  ]);

  const parentIds = [...new Set([
    ...(paymentRows || []).map((row) => row.parent_user_id),
    ...(subscriptionRows || []).map((row) => row.parent_user_id),
  ].filter(Boolean))];
  const parents = parentIds.length
    ? await selectRows('profiles', `select=id,name,role&id=in.(${parentIds.map(encodeURIComponent).join(',')})`)
    : [];
  const parentById = new Map((parents || []).map((row) => [row.id, row]));

  return {
    range: { days: safeDays, since },
    stats: {
      succeededPayments,
      pendingCheckouts,
      failedPayments,
      activeSubscriptions,
      pastDueSubscriptions,
      receiptsPending,
      confirmedZoomSessions,
      revenueSampled: succeededPayments > (revenueRows || []).length,
      revenueByCurrency: revenueByCurrency(revenueRows),
    },
    payments: (paymentRows || []).map((row) => ({
      id: row.id,
      parent: publicParent(parentById.get(row.parent_user_id)),
      plan: row.plan,
      billingPeriod: row.billing_period,
      amountMinorUnits: Number(row.amount_minor_units) || 0,
      currency: String(row.currency || '').toLowerCase(),
      status: row.status,
      receiptStatus: row.receipt_status,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    })),
    subscriptions: (subscriptionRows || []).map((row) => ({
      id: row.id,
      parent: publicParent(parentById.get(row.parent_user_id)),
      plan: row.plan,
      billingPeriod: row.billing_period,
      currency: String(row.currency || '').toLowerCase(),
      status: row.status,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    activity: activityRows || [],
  };
}
