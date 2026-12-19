import { BILLING_CATALOG, PAID_CHILD_PROFILE_LIMITS } from '../billingCatalog.js';

// A plan is only honoured once the subscription behind it is live. 'past_due'
// and 'canceled' still appear in the table, so status is the gate, not the row.
const PAID_STATUSES = new Set(['active', 'trialing']);
const COUNTED_CHILD_STATUSES = ['pending_consent', 'active'];

export function paidProfileLimit(limit) {
  const requested = Number.isFinite(limit) ? Math.trunc(limit) : PAID_CHILD_PROFILE_LIMITS.maximum;
  return Math.min(PAID_CHILD_PROFILE_LIMITS.maximum, Math.max(PAID_CHILD_PROFILE_LIMITS.minimum, requested));
}

export function planEntitlement(planId) {
  const plan = BILLING_CATALOG[planId] || BILLING_CATALOG.free;
  return {
    plan: plan.id,
    // Paying for any tier buys at least five children and at most ten.
    profileLimit: plan.id === 'free' ? plan.profileLimit : paidProfileLimit(plan.profileLimit),
    zoomLessons: Boolean(plan.zoomLessons),
    familyTasks: Boolean(plan.familyTasks),
  };
}

/**
 * Family is the only plan that carries Zoom sessions and family tasks, so a
 * lapsed or unpaid subscription silently drops back to the base allowance.
 */
export async function resolveParentEntitlement(admin, parentUserId) {
  const { data, error } = await admin
    .from('subscriptions')
    .select('plan,status')
    .eq('parent_user_id', parentUserId);
  if (error) throw error;

  const active = (data || []).filter((row) => PAID_STATUSES.has(row?.status));
  const family = active.some((row) => row?.plan === 'family');
  if (family) return planEntitlement('family');

  const premium = active.some((row) => row?.plan === 'premium');
  return planEntitlement(premium ? 'premium' : 'free');
}

/**
 * Counts the profiles a parent already owns: children they manage plus children
 * claimed through a guardian access request, which are separate rows.
 */
export async function countChildProfiles(admin, parentUserId, parentEmail) {
  const { count, error } = await admin
    .from('children')
    .select('id', { count: 'exact', head: true })
    .eq('parent_user_id', parentUserId)
    .in('status', COUNTED_CHILD_STATUSES);
  if (error) throw error;

  let claimed = 0;
  if (parentEmail) {
    const { data, error: claimError } = await admin
      .from('guardian_access_requests')
      .select('claimed_by')
      .eq('status', 'used')
      .ilike('parent_email', parentEmail);
    if (claimError) throw claimError;
    claimed = new Set((data || []).map((row) => row?.claimed_by).filter(Boolean)).size;
  }

  return Number(count || 0) + claimed;
}

export function childProfileLimitMessage(entitlement) {
  if (entitlement.plan === 'family') {
    return `Your Family plan already has ${entitlement.profileLimit} child profiles. Contact support if you need more.`;
  }
  return `Your current plan includes ${entitlement.profileLimit} child profiles. Choose the Family plan to add up to ${BILLING_CATALOG.family.profileLimit}.`;
}
