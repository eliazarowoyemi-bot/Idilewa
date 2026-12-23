import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, formatUsd, getPlanQuote } from '../src/billingCatalog.js';
import { validateChildRegistration } from '../src/server/childRegistration.js';
import { readStripePublishableKey, readStripeSecretKey, stripeSecretKeyStatus,
  describeCheckoutStripeError,
  validatePaidPlan,
  buildStripeCheckoutSessionParams,
  readCheckoutPaymentMethod,
  validateCheckoutContact,
  verifyCompletedStripeSession,
} from '../src/server/billing.js';
import { GuardianConsentError } from '../src/server/guardianConsent.js';

test('server and page billing catalog prices are expressed in USD cents', () => {
  assert.equal(getPlanQuote('premium', 'monthly').amountMinorUnits, 4_900);
  assert.equal(getPlanQuote('premium', 'yearly').amountMinorUnits, 49_000);
  assert.equal(getPlanQuote('family', 'monthly').amountMinorUnits, 2_900);
  assert.equal(getPlanQuote('family', 'yearly').amountMinorUnits, 29_000);
  assert.equal(formatUsd(4_900), '$49');
  assert.equal(getPlanQuote('family', 'monthly').currency, 'USD');
  assert.throws(() => validatePaidPlan('free', 'monthly'), GuardianConsentError);
  assert.equal(validatePaidPlan('family', 'yearly').amountMinorUnits, 29_000);
});

test('families can price plans in seven currencies', () => {
  assert.equal(getPlanQuote('premium', 'monthly', 'GBP').currency, 'GBP');
  assert.equal(getPlanQuote('premium', 'monthly', 'gbp').amountMinorUnits, 3_900);
  assert.equal(formatMoney(7_500, 'JPY'), '¥7,500');
  assert.equal(formatMoney(7_600_000, 'NGN'), '₦76,000');
  assert.equal(formatMoney(4_900, 'USD'), '$49');
  assert.equal(getPlanQuote('premium', 'monthly', 'ZZZ'), null);
  assert.throws(() => validatePaidPlan('premium', 'monthly', 'ZZZ'), GuardianConsentError);

  const naira = validatePaidPlan('premium', 'monthly', 'NGN');
  assert.equal(naira.currency, 'NGN');
  assert.equal(naira.chargeCurrency, 'USD');
  assert.equal(naira.chargeAmountMinorUnits, 4_900);
});

test('stripe charges the currency the parent picked', () => {
  const params = buildStripeCheckoutSessionParams({
    attempt: {
      id: 'attempt-eur',
      parent_user_id: 'parent-eur',
      zoom_session_id: 'session-eur',
    },
    quote: validatePaidPlan('premium', 'yearly', 'EUR'),
    origin: 'https://idilewa.com',
    stripeCustomerId: 'cus_test_customer',
    expiresAt: 1_900_000_000,
  });
  assert.equal(params.line_items[0].price_data.currency, 'eur');
  assert.equal(params.line_items[0].price_data.unit_amount, 45_000);
  assert.equal(params.metadata.amount_minor_units, '45000');
  assert.equal(params.metadata.display_currency, 'EUR');
});

test('the public stripe key comes from either publishable key name', () => {
  assert.equal(readStripePublishableKey({ STRIPE_PUBLISHABLE_KEY: 'pk_test_example123' }), 'pk_test_example123');
  assert.equal(readStripePublishableKey({ VITE_STRIPE_PUBLISHABLE_KEY: 'pk_live_example123' }), 'pk_live_example123');
  assert.equal(readStripePublishableKey({ STRIPE_PUBLISHABLE_KEY: 'sk_live_bad' }), '');
  assert.equal(readStripePublishableKey({}), '');
  assert.equal(readStripePublishableKey({ VITE_STRIPE_PUBLISHABLE_KEY: ' "pk_live_spaces123" ' }), 'pk_live_spaces123');
  assert.equal(readStripePublishableKey({ VITE_STRIPE_PUBLISHABLE: 'pk_live_nokeyname123' }), 'pk_live_nokeyname123');
  assert.equal(readStripePublishableKey({ STRIPE_LIVE_PUBLISHABLE_KEY: 'pk_live_alt123' }), 'pk_live_alt123');
});

test('the stripe secret key comes from either secret key name', () => {
  assert.equal(readStripeSecretKey({ STRIPE_SECRET_KEY: 'sk_live_main123' }), 'sk_live_main123');
  assert.equal(readStripeSecretKey({ STRIPE_LIVE_SECRET_KEY: ' sk_live_alt123 ' }), 'sk_live_alt123');
  assert.equal(readStripeSecretKey({}), '');
});

test('the stripe secret key is cleaned and a bad variable does not hide a good one', () => {
  assert.equal(readStripeSecretKey({ STRIPE_LIVE_SECRET_KEY: '"sk_live_quoted123"' }), 'sk_live_quoted123');
  assert.equal(readStripeSecretKey({ STRIPE_LIVE_SECRET_KEY: '\uFEFFsk_live_bom123\n' }), 'sk_live_bom123');
  assert.equal(readStripeSecretKey({ STRIPE_LIVE_SECRET_KEY: 'rk_live_restricted123' }), 'rk_live_restricted123');
  assert.equal(readStripeSecretKey({ STRIPE_SECRET_KEY_LIVE: 'sk_test_alias123' }), 'sk_test_alias123');
  assert.equal(
    readStripeSecretKey({ STRIPE_SECRET_KEY: 'pk_live_wrong123', STRIPE_LIVE_SECRET_KEY: 'sk_live_real123' }),
    'sk_live_real123',
  );
  assert.equal(readStripeSecretKey({ STRIPE_SECRET_KEY: 'pk_live_wrong123' }), '');
});

test('checkout reports why the stripe secret key is unusable', () => {
  assert.deepEqual(stripeSecretKeyStatus({}), { status: 'missing', variable: null });
  assert.deepEqual(
    stripeSecretKeyStatus({ STRIPE_LIVE_SECRET_KEY: 'sk_live_ok123' }),
    { status: 'ready', variable: 'STRIPE_LIVE_SECRET_KEY' },
  );
  assert.deepEqual(
    stripeSecretKeyStatus({ STRIPE_LIVE_SECRET_KEY: 'pk_live_wrong123' }),
    { status: 'publishable-key-in-secret-variable', variable: 'STRIPE_LIVE_SECRET_KEY' },
  );
  assert.deepEqual(
    stripeSecretKeyStatus({ STRIPE_WEBHOOK_SECRET: 'whsec_x', STRIPE_SECRET_KEY: 'whsec_wrong123' }),
    { status: 'webhook-secret-in-secret-variable', variable: 'STRIPE_SECRET_KEY' },
  );
});

test('child registration requires matching parent identity and valid consent choices', () => {
  const input = {
    childName: 'Ayo',
    childEmail: 'ayo.learner@example.com',
    childPassword: 'Talkingdrum7',
    ageGroup: '6_8',
    gender: null,
    avatar: 'a1',
    languages: ['yoruba'],
    interests: ['stories'],
    parentName: 'Parent Example',
    parentEmail: 'PARENT@example.com',
    relationship: 'parent',
    consent: true,
    marketingOptIn: false,
  };
  assert.equal(validateChildRegistration(input, 'parent@example.com').childName, 'Ayo');
  assert.throws(() => validateChildRegistration(input, 'different@example.com'), GuardianConsentError);
  assert.throws(
    () => validateChildRegistration({ ...input, consent: false }, 'parent@example.com'),
    GuardianConsentError,
  );
  assert.throws(
    () => validateChildRegistration({ ...input, languages: ['unknown'] }, 'parent@example.com'),
    GuardianConsentError,
  );
});

test('checkout verification rejects any owner, plan, amount, or payment mismatch', () => {
  const attempt = {
    id: 'attempt-1',
    parent_user_id: 'parent-1',
    plan: 'premium',
    billing_period: 'monthly',
    amount_minor_units: 4_900,
    currency: 'usd',
    stripe_checkout_session_id: 'cs_test_checkout',
  };
  const session = {
    id: attempt.stripe_checkout_session_id,
    mode: 'subscription',
    status: 'complete',
    payment_status: 'paid',
    currency: 'usd',
    amount_total: attempt.amount_minor_units,
    metadata: {
      payment_attempt_id: attempt.id,
      parent_user_id: attempt.parent_user_id,
      plan_id: attempt.plan,
      billing_period: attempt.billing_period,
      amount_minor_units: String(attempt.amount_minor_units),
    },
    subscription: 'sub_test_subscription',
  };
  assert.equal(verifyCompletedStripeSession(session, attempt), 'sub_test_subscription');
  assert.throws(
    () => verifyCompletedStripeSession({ ...session, amount_total: 1 }, attempt),
    GuardianConsentError,
  );
  assert.throws(
    () => verifyCompletedStripeSession({
      ...session,
      metadata: { ...session.metadata, parent_user_id: 'another-parent' },
    }, attempt),
    GuardianConsentError,
  );
});

test('embedded subscription checkout uses USD and allows card, US bank account, and Link', () => {
  const quote = validatePaidPlan('premium', 'monthly');
  const params = buildStripeCheckoutSessionParams({
    attempt: {
      id: 'attempt-1',
      parent_user_id: 'parent-1',
      zoom_session_id: 'session-1',
    },
    quote,
    origin: 'http://localhost:3000',
    stripeCustomerId: 'cus_test_customer',
    expiresAt: 1_900_000_000,
  });

  assert.equal(params.ui_mode, 'elements');
  assert.equal(params.mode, 'subscription');
  assert.equal(params.customer, 'cus_test_customer');
  assert.deepEqual(params.allowed_payment_method_types, ['card', 'us_bank_account', 'link']);
  assert.equal(params.metadata.payment_method, 'other');
  assert.equal(params.line_items[0].price_data.currency, 'usd');
  assert.equal(params.line_items[0].price_data.unit_amount, 4_900);
  assert.match(params.return_url, /session_id=\{CHECKOUT_SESSION_ID\}/);
});

test('the payment page picks one Stripe method per parent choice', () => {
  const quote = validatePaidPlan('premium', 'monthly');
  const build = (paymentMethod) => buildStripeCheckoutSessionParams({
    attempt: {
      id: 'attempt-method',
      parent_user_id: 'parent-method',
      zoom_session_id: 'session-method',
    },
    quote,
    origin: 'https://idilewa.com',
    stripeCustomerId: 'cus_test_customer',
    expiresAt: 1_900_000_000,
    paymentMethod,
  });

  assert.deepEqual(build('card').allowed_payment_method_types, ['card']);
  assert.equal(build('card').metadata.payment_method, 'card');
  assert.deepEqual(build('link').allowed_payment_method_types, ['card', 'link']);
  assert.deepEqual(build('bank').allowed_payment_method_types, ['us_bank_account']);
  assert.deepEqual(build('other').allowed_payment_method_types, ['card', 'us_bank_account', 'link']);
  assert.deepEqual(build('unknown').allowed_payment_method_types, ['card', 'us_bank_account', 'link']);
  assert.equal(readCheckoutPaymentMethod('card'), 'card');
  assert.equal(readCheckoutPaymentMethod('bitcoin'), 'other');
});

test('checkout turns Stripe failures into clear, safe messages', () => {
  assert.equal(describeCheckoutStripeError(new Error('plain error')), null);
  assert.match(describeCheckoutStripeError({
    type: 'StripeAuthenticationError',
    statusCode: 401,
    message: 'Invalid API Key provided: sk_live_secretvalue',
  }).message, /did not accept the live secret key/);
  assert.match(describeCheckoutStripeError({
    type: 'StripeInvalidRequestError',
    statusCode: 400,
    message: 'Your account cannot currently make live charges.',
  }).message, /Finish Stripe account activation/);
  assert.match(describeCheckoutStripeError({
    type: 'StripeInvalidRequestError',
    statusCode: 400,
    message: 'The link payment method type requires card to also be allowed.',
  }).message, /Stripe Link needs card payments enabled/);
  assert.match(describeCheckoutStripeError({
    type: 'StripeAPIError',
    statusCode: 500,
    message: 'Stripe is down',
  }).message, /Stripe could not prepare the payment form/);
});

test('a subscription checkout without a session omits the zoom session metadata', () => {
  const params = buildStripeCheckoutSessionParams({
    attempt: {
      id: 'attempt-plain',
      parent_user_id: 'parent-plain',
      zoom_session_id: null,
    },
    quote: validatePaidPlan('premium', 'monthly'),
    origin: 'https://idilewa.com',
    stripeCustomerId: 'cus_test_customer',
    expiresAt: 1_900_000_000,
    paymentMethod: 'card',
  });

  assert.equal(Object.hasOwn(params.metadata, 'zoom_session_id'), false);
  assert.deepEqual(params.allowed_payment_method_types, ['card']);
});

test('parents can pay without a phone number, and profile details fill in the rest', () => {
  assert.deepEqual(validateCheckoutContact({}, {
    name: 'Parent Example',
    email: 'PARENT@example.com',
    phone: '',
  }), {
    name: 'Parent Example',
    email: 'parent@example.com',
    phone: '',
  });
});

test('checkout contact details are validated and normalized before Stripe customer creation', () => {
  assert.deepEqual(validateCheckoutContact({
    customerName: '  Ìyá Example  ',
    customerEmail: 'PARENT@EXAMPLE.COM',
    customerPhone: '+1 (415) 555-0134',
  }), {
    name: 'Ìyá Example',
    email: 'parent@example.com',
    phone: '+1 (415) 555-0134',
  });
  assert.throws(() => validateCheckoutContact({
    customerName: 'Parent',
    customerEmail: 'invalid',
    customerPhone: '+1 415 555 0134',
  }), GuardianConsentError);
  assert.throws(() => validateCheckoutContact({
    customerName: 'Parent',
    customerEmail: 'parent@example.com',
    customerPhone: '555',
  }), GuardianConsentError);
});

test('legacy NGN checkout records remain verifiable during currency migration', () => {
  const attempt = {
    id: 'legacy-attempt',
    parent_user_id: 'parent-legacy',
    plan: 'premium',
    billing_period: 'monthly',
    amount_kobo: 150_000,
    stripe_checkout_session_id: 'cs_test_legacy',
  };
  const session = {
    id: attempt.stripe_checkout_session_id,
    mode: 'subscription',
    status: 'complete',
    payment_status: 'paid',
    currency: 'ngn',
    amount_total: 150_000,
    metadata: {
      payment_attempt_id: attempt.id,
      parent_user_id: attempt.parent_user_id,
      plan_id: attempt.plan,
      billing_period: attempt.billing_period,
      amount_kobo: '150000',
    },
    subscription: 'sub_test_legacy',
  };

  assert.equal(verifyCompletedStripeSession(session, attempt), 'sub_test_legacy');
});
