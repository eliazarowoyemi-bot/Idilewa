import { BILLING_CATALOG, formatMoney, getCurrency } from './billingCatalog.js';

export const HISTORY_ENDPOINT = '/api/payments/history';
export const HISTORY_DIALOG_ID = 'paymentHistoryDialog';
export const HISTORY_BODY_ID = 'paymentHistoryBody';

const STATUS_COPY = Object.freeze({
  succeeded: Object.freeze({ label: 'Paid', tone: 'paid' }),
  pending: Object.freeze({ label: 'Pending', tone: 'waiting' }),
  creating: Object.freeze({ label: 'Pending', tone: 'waiting' }),
  failed: Object.freeze({ label: 'Failed', tone: 'failed' }),
  cancelled: Object.freeze({ label: 'Cancelled', tone: 'failed' }),
  expired: Object.freeze({ label: 'Expired', tone: 'failed' }),
});

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A status the page has never seen is still shown, never guessed as paid. */
export function paymentStatusCopy(status) {
  return STATUS_COPY[String(status ?? '').trim().toLowerCase()] || Object.freeze({ label: 'In progress', tone: 'waiting' });
}

export function planLabel(planId) {
  const plan = BILLING_CATALOG[String(planId ?? '').trim().toLowerCase()];
  return plan ? plan.name : 'Plan';
}

export function periodLabel(billingPeriod) {
  const value = String(billingPeriod ?? '').trim().toLowerCase();
  if (value === 'monthly') return 'Monthly';
  if (value === 'yearly') return 'Yearly';
  return '';
}

export function amountLabel(amountMinorUnits, currency) {
  const code = String(currency ?? '').trim().toUpperCase();
  if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits < 0) return '';
  if (!getCurrency(code)) return '';
  try {
    return formatMoney(amountMinorUnits, code);
  } catch {
    return '';
  }
}

export function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return DATE_FORMAT.format(date);
}

export function paymentView(payment) {
  const status = paymentStatusCopy(payment?.status);
  const settled = payment?.paid_at || payment?.created_at || '';
  const amountMinorUnits = Number.isSafeInteger(payment?.amount_minor_units) ? payment.amount_minor_units : 0;
  return {
    id: String(payment?.id ?? ''),
    plan: planLabel(payment?.plan),
    period: periodLabel(payment?.billing_period),
    amount: amountLabel(amountMinorUnits, payment?.currency),
    amountMinorUnits,
    currency: String(payment?.currency ?? '').trim().toUpperCase(),
    status: status.label,
    tone: status.tone,
    paid: status.tone === 'paid',
    date: dateLabel(settled),
    at: new Date(settled || 0).getTime() || 0,
  };
}

export function paymentViews(payments) {
  return (Array.isArray(payments) ? payments : [])
    .map(paymentView)
    .sort((left, right) => right.at - left.at);
}

/** A receipt never adds pounds to dollars: one total per currency, side by side. */
export function paidTotals(views) {
  const totals = new Map();
  for (const view of views) {
    if (!view.paid || !view.currency) continue;
    totals.set(view.currency, (totals.get(view.currency) || 0) + view.amountMinorUnits);
  }
  return [...totals.entries()].map(([currency, amountMinorUnits]) => ({
    currency,
    amountMinorUnits,
    label: amountLabel(amountMinorUnits, currency),
  }));
}

export function receiptMarkup(view) {
  if (!view) return '';
  const detail = [view.plan, view.period, view.date].filter(Boolean).map(escapeHtml).join(' · ');
  return `
    <div class="ph-receipt" data-tone="${escapeHtml(view.tone)}">
      <p class="ph-receipt__eyebrow">${escapeHtml(view.status)}</p>
      <p class="ph-receipt__amount">${escapeHtml(view.amount || 'Amount on file')}</p>
      <p class="ph-receipt__detail">${detail}</p>
    </div>
  `;
}

function rowMarkup(view, highlightId) {
  const current = highlightId && view.id === highlightId;
  const meta = [view.period, view.date].filter(Boolean).map(escapeHtml).join(' · ');
  return `
    <li class="ph-row" data-tone="${escapeHtml(view.tone)}"${current ? ' aria-current="true"' : ''}>
      <span class="ph-row__plan">${escapeHtml(view.plan)}</span>
      <span class="ph-row__amount">${escapeHtml(view.amount || '—')}</span>
      <span class="ph-row__meta">${meta || 'Date not recorded'}</span>
      <span class="ph-row__status" data-tone="${escapeHtml(view.tone)}">${escapeHtml(view.status)}</span>
    </li>
  `;
}

/**
 * One block of markup for every state the dialog can be in, so a payment that
 * succeeds never opens an empty box: loading, a failure with its own retry, no
 * payments yet, or the list itself.
 */
export function historyMarkup({ payments = [], error = '', loading = false, highlightId = '' } = {}) {
  if (loading) {
    return '<p class="ph-note" role="status">Loading your payment history…</p>';
  }
  if (error) {
    return `
      <div class="ph-note ph-note--error" role="alert">
        <p>${escapeHtml(error)}</p>
        <button type="button" class="ph-btn" data-ph-retry>Try again</button>
      </div>
    `;
  }
  const views = paymentViews(payments);
  if (!views.length) {
    return '<p class="ph-note">No payments yet. Your first payment will appear here.</p>';
  }
  const totals = paidTotals(views);
  const total = totals.length
    ? `<p class="ph-total">Paid so far ${totals.map((entry) => `<strong>${escapeHtml(entry.label)}</strong>`).join(' · ')}</p>`
    : '';
  const receipt = receiptMarkup(views.find((view) => view.id === highlightId) || (highlightId ? views[0] : null));
  return `${receipt}${total}<ul class="ph-list">${views.map((view) => rowMarkup(view, highlightId)).join('')}</ul>`;
}

export async function fetchPaymentHistory(getToken) {
  const token = await getToken();
  const response = await fetch(HISTORY_ENDPOINT, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || 'Your payment history could not be loaded.');
  }
  return {
    payments: Array.isArray(payload?.payments) ? payload.payments : [],
    subscriptions: Array.isArray(payload?.subscriptions) ? payload.subscriptions : [],
  };
}

function dialogNode() {
  return document.getElementById(HISTORY_DIALOG_ID);
}

function bodyNode() {
  return document.getElementById(HISTORY_BODY_ID);
}

function openDialog(dialog) {
  if (typeof dialog?.showModal !== 'function') return;
  if (!dialog.open) dialog.showModal();
}

export function closePaymentHistory() {
  const dialog = dialogNode();
  if (dialog?.open) dialog.close();
}

/**
 * The page owns the token and the copy; this owns the dialog. `highlightNewest`
 * is the payment just confirmed, so the receipt sits above the list instead of
 * leaving a parent to find their own row.
 */
export function initPaymentHistory({ getToken, load = fetchPaymentHistory } = {}) {
  let lastRequest = { highlightNewest: false, fallback: null };

  async function open({ highlightNewest = false, fallback = null } = {}) {
    const dialog = dialogNode();
    const body = bodyNode();
    if (!dialog || !body) return null;
    lastRequest = { highlightNewest, fallback };
    body.innerHTML = historyMarkup({ loading: true });
    openDialog(dialog);
    try {
      const data = await load(getToken);
      const views = paymentViews(data.payments);
      const newest = views.find((view) => view.paid) || views[0];
      body.innerHTML = historyMarkup({
        payments: data.payments,
        highlightId: highlightNewest ? newest?.id || '' : '',
      });
      return data;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Your payment history could not be loaded.';
      body.innerHTML = `${fallback ? receiptMarkup(fallback) : ''}${historyMarkup({ error: message })}`;
      return null;
    }
  }

  function bind() {
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest('[data-ph-open]')) {
        event.preventDefault();
        void open();
        return;
      }
      if (target.closest('[data-ph-retry]')) {
        event.preventDefault();
        void open(lastRequest);
        return;
      }
      if (target.closest('[data-ph-close]')) {
        event.preventDefault();
        closePaymentHistory();
      }
    });
    const dialog = dialogNode();
    // A click on the backdrop lands on the dialog element itself, never on the
    // panel inside it, which is the one reliable way to close a native dialog.
    dialog?.addEventListener('click', (event) => {
      if (event.target === dialog) closePaymentHistory();
    });
  }

  function setAvailable(available) {
    const trigger = document.getElementById('paymentHistoryBtn');
    if (trigger) trigger.hidden = !available;
  }

  bind();
  return { open, setAvailable };
}
