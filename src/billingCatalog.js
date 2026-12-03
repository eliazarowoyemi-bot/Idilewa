export const BILLING_CATALOG = Object.freeze({
  free: Object.freeze({
    id: 'free',
    name: 'Free Plan',
    profileLimit: 1,
    pricesUsdCents: Object.freeze({ monthly: 0, yearly: 0 }),
  }),
  premium: Object.freeze({
    id: 'premium',
    name: 'Premium Plan',
    profileLimit: 1,
    pricesUsdCents: Object.freeze({ monthly: 4_900, yearly: 49_000 }),
  }),
  family: Object.freeze({
    id: 'family',
    name: 'Family Plan',
    profileLimit: 4,
    pricesUsdCents: Object.freeze({ monthly: 2_900, yearly: 29_000 }),
  }),
});

export const BILLING_PERIODS = Object.freeze(['monthly', 'yearly']);

export function getPlanQuote(planId, billingPeriod) {
  const plan = BILLING_CATALOG[planId];
  if (!plan || !BILLING_PERIODS.includes(billingPeriod)) return null;

  return {
    planId: plan.id,
    planName: plan.name,
    billingPeriod,
    amountMinorUnits: plan.pricesUsdCents[billingPeriod],
    currency: 'USD',
    profileLimit: plan.profileLimit,
  };
}

export function formatUsd(amountMinorUnits) {
  if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits < 0) {
    throw new TypeError('A USD amount in cents must be a non-negative safe integer.');
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amountMinorUnits / 100);
}
