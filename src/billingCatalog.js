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

/**
 * The plans are sold in GBP. Every other currency on the page is an indicative
 * conversion of that GBP price, rounded to a price point a family expects to
 * see, so a figure that was never reviewed can never reach a card.
 */
export const GBP_PLAN_PRICES = Object.freeze({
  free: Object.freeze({ monthly: 0, yearly: 0 }),
  premium: Object.freeze({ monthly: 999, yearly: 9_999 }),
  family: Object.freeze({ monthly: 1_299, yearly: 12_999 }),
});

const INDICATIVE_RATES_FROM_GBP = Object.freeze({
  USD: 1.27,
  EUR: 1.16,
  JPY: 195,
  CAD: 1.72,
  AUD: 1.95,
  NGN: 1_990,
});

function roundToPricePoint(amountMinorUnits, meta) {
  if (amountMinorUnits === 0) return 0;
  // Zero-decimal currencies look wrong with pennies, and naira is quoted in
  // thousands, so both round to a round figure instead of to ".99".
  if (meta.zeroDecimal) return Math.round(amountMinorUnits / 1_000) * 1_000;
  if (meta.code === 'NGN') return Math.round(amountMinorUnits / 100_000) * 100_000;
  return Math.ceil(amountMinorUnits / 100) * 100 - 1;
}

const PRICES = Object.freeze(Object.fromEntries(
  Object.entries(GBP_PLAN_PRICES).map(([planId, amounts]) => [
    planId,
    Object.freeze(Object.fromEntries(CURRENCIES.map((meta) => {
      const rate = meta.code === 'GBP' ? 1 : INDICATIVE_RATES_FROM_GBP[meta.code];
      return [meta.code, Object.freeze([
        roundToPricePoint(amounts.monthly * rate, meta),
        roundToPricePoint(amounts.yearly * rate, meta),
      ])];
    }))),
  ]),
));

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
    name: 'Free',
    profileLimit: UNLIMITED_CHILD_PROFILES,
    zoomLessons: false,
    familyTasks: false,
    pricesUsdCents: Object.freeze({ monthly: 0, yearly: 0 }),
  }),
  premium: Object.freeze({
    id: 'premium',
    name: 'Premium Learner',
    profileLimit: UNLIMITED_CHILD_PROFILES,
    zoomLessons: false,
    familyTasks: false,
    pricesUsdCents: Object.freeze({ monthly: 4_900, yearly: 49_000 }),
  }),
  family: Object.freeze({
    id: 'family',
    name: 'Family Plus',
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

/**
 * How much a year of yearly billing saves against twelve monthly payments, in
 * the currency being shown. Null when the plan has no yearly price.
 */
export function yearlySavingMinorUnits(planId, currency = 'GBP') {
  const monthly = getPriceMinorUnits(planId, 'monthly', currency);
  const yearly = getPriceMinorUnits(planId, 'yearly', currency);
  if (monthly === null || yearly === null || monthly === 0) return null;
  return Math.max(0, monthly * 12 - yearly);
}

export function yearlySavingPercent(planId, currency = 'GBP') {
  const monthly = getPriceMinorUnits(planId, 'monthly', currency);
  const saving = yearlySavingMinorUnits(planId, currency);
  if (!monthly || saving === null) return null;
  return Math.round((saving / (monthly * 12)) * 100);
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
