export const BILLING_PERIODS = Object.freeze(['monthly', 'yearly']);

/**
 * Currencies a family can pick on the pricing page.
 * `amounts` are in the minor unit of the currency: cents for most currencies,
 * whole yen for JPY (a zero-decimal currency), kobo for NGN.
 * Stripe cannot charge NGN, so naira prices are charged in USD at the
 * catalogue USD price. `chargeCurrency` on a quote says which currency Stripe uses.
 */
export const CURRENCIES = Object.freeze([
  Object.freeze({ code: 'USD', name: 'US dollar', symbol: '$', zeroDecimal: false, chargeCurrency: 'USD' }),
  Object.freeze({ code: 'GBP', name: 'British pound', symbol: '£', zeroDecimal: false, chargeCurrency: 'GBP' }),
  Object.freeze({ code: 'EUR', name: 'Euro', symbol: '€', zeroDecimal: false, chargeCurrency: 'EUR' }),
  Object.freeze({ code: 'JPY', name: 'Japanese yen', symbol: '¥', zeroDecimal: true, chargeCurrency: 'JPY' }),
  Object.freeze({ code: 'CAD', name: 'Canadian dollar', symbol: 'CA$', zeroDecimal: false, chargeCurrency: 'CAD' }),
  Object.freeze({ code: 'AUD', name: 'Australian dollar', symbol: 'A$', zeroDecimal: false, chargeCurrency: 'AUD' }),
  Object.freeze({ code: 'NGN', name: 'Nigerian naira', symbol: '₦', zeroDecimal: false, chargeCurrency: 'USD' }),
]);

const PRICES = Object.freeze({
  free: Object.freeze({ USD: [0, 0], GBP: [0, 0], EUR: [0, 0], JPY: [0, 0], CAD: [0, 0], AUD: [0, 0], NGN: [0, 0] }),
  premium: Object.freeze({
    USD: [4_900, 49_000],
    GBP: [3_900, 39_000],
    EUR: [4_500, 45_000],
    JPY: [7_500, 75_000],
    CAD: [6_700, 67_000],
    AUD: [7_600, 76_000],
    NGN: [7_600_000, 76_000_000],
  }),
  family: Object.freeze({
    USD: [2_900, 29_000],
    GBP: [2_400, 24_000],
    EUR: [2_700, 27_000],
    JPY: [4_500, 45_000],
    CAD: [4_000, 40_000],
    AUD: [4_500, 45_000],
    NGN: [4_500_000, 45_000_000],
  }),
});

/**
 * A paid subscription carries no profile cap. The free plan carries three.
 * "No cap" is Number.POSITIVE_INFINITY so the comparisons in the handlers stay
 * plain arithmetic; anything that leaves the server turns it into a label.
 */
export const UNLIMITED_CHILD_PROFILES = Number.POSITIVE_INFINITY;

export function profileLimitLabel(limit) {
  return Number.isFinite(limit) ? String(limit) : 'Unlimited';
}

export const BILLING_CATALOG = Object.freeze({
  free: Object.freeze({
    id: 'free',
    name: 'Free Plan',
    profileLimit: UNLIMITED_CHILD_PROFILES,
    zoomLessons: false,
    familyTasks: false,
    pricesUsdCents: Object.freeze({ monthly: 0, yearly: 0 }),
  }),
  premium: Object.freeze({
    id: 'premium',
    name: 'Premium Plan',
    profileLimit: UNLIMITED_CHILD_PROFILES,
    zoomLessons: false,
    familyTasks: false,
    pricesUsdCents: Object.freeze({ monthly: 4_900, yearly: 49_000 }),
  }),
  family: Object.freeze({
    id: 'family',
    name: 'Family Plan',
    profileLimit: UNLIMITED_CHILD_PROFILES,
    zoomLessons: true,
    familyTasks: true,
    pricesUsdCents: Object.freeze({ monthly: 2_900, yearly: 29_000 }),
  }),
});

export function getCurrency(code = 'USD') {
  const normalized = String(code).trim().toUpperCase();
  return CURRENCIES.find((currency) => currency.code === normalized) || null;
}

export function isSupportedCurrency(code) {
  return Boolean(getCurrency(code));
}

export function getPriceMinorUnits(planId, billingPeriod, currency = 'USD') {
  const meta = getCurrency(currency);
  if (!meta || !BILLING_PERIODS.includes(billingPeriod) || !PRICES[planId]) return null;
  const index = billingPeriod === 'yearly' ? 1 : 0;
  return PRICES[planId]?.[meta.code]?.[index] ?? null;
}

export function getPlanQuote(planId, billingPeriod, currency = 'USD') {
  const plan = BILLING_CATALOG[planId];
  const meta = getCurrency(currency);
  if (!plan || !meta || !BILLING_PERIODS.includes(billingPeriod)) return null;

  const amountMinorUnits = getPriceMinorUnits(plan.id, billingPeriod, meta.code);
  if (amountMinorUnits === null) return null;

  const chargeCurrency = meta.chargeCurrency;
  const chargeAmountMinorUnits = chargeCurrency === meta.code
    ? amountMinorUnits
    : getPriceMinorUnits(plan.id, billingPeriod, chargeCurrency);
  if (chargeAmountMinorUnits === null) return null;

  return {
    planId: plan.id,
    planName: plan.name,
    billingPeriod,
    amountMinorUnits,
    currency: meta.code,
    chargeCurrency,
    chargeAmountMinorUnits,
    // JSON has no way to say "no cap", so the number is null and the label carries it.
    profileLimit: Number.isFinite(plan.profileLimit) ? plan.profileLimit : null,
    profileLimitLabel: profileLimitLabel(plan.profileLimit),
  };
}

export function formatMoney(amountMinorUnits, currency = 'USD') {
  const meta = getCurrency(currency);
  if (!meta) throw new TypeError(`Unknown currency: ${currency}`);
  if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits < 0) {
    throw new TypeError(`A ${meta.code} amount must be a non-negative safe integer.`);
  }
  const value = meta.zeroDecimal ? amountMinorUnits : amountMinorUnits / 100;
  const hasCents = !meta.zeroDecimal && amountMinorUnits % 100 !== 0;
  const digits = hasCents ? 2 : 0;
  const number = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${meta.symbol}${number}`;
}

export function formatUsd(amountMinorUnits) {
  return formatMoney(amountMinorUnits, 'USD');
}

export function currencyLabel(currency = 'USD') {
  const meta = getCurrency(currency);
  return meta ? `${meta.code} · ${meta.name}` : 'USD · US dollar';
}
