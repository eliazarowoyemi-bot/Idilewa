import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { buildStripeCheckoutSessionParams, persistCompletedSession } from '../src/server/billing.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the security policy lets Stripe load, report and complete a card payment', async () => {
  const policy = JSON.parse(await read('vercel.json')).headers
    .find((entry) => entry.source === '/(.*)')
    .headers.find((header) => header.key.toLowerCase() === 'content-security-policy').value;
  const directive = (name) => policy.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) || '';

  // Stripe.js is served from js.stripe.com and confirmed from api.stripe.com;
  // telemetry and the fraud fingerprint come from m.stripe.network. A missing
  // host here fails the confirmation with no message on screen.
  assert.match(directive('script-src'), /https:\/\/js\.stripe\.com/);
  assert.match(directive('connect-src'), /https:\/\/api\.stripe\.com/);
  assert.match(directive('connect-src'), /https:\/\/js\.stripe\.com/);
  assert.match(directive('connect-src'), /https:\/\/m\.stripe\.network/);
  assert.match(directive('connect-src'), /https:\/\/\*\.stripe\.com/);
  assert.match(directive('frame-src'), /https:\/\/js\.stripe\.com/);
  assert.match(directive('frame-src'), /https:\/\/m\.stripe\.network/);
  assert.match(directive('frame-src'), /https:\/\/\*\.stripe\.com/);
  assert.match(directive('form-action'), /https:\/\/hooks\.stripe\.com/);
});

test('the pay button explains an incomplete form instead of going quiet', async () => {
  const source = await read('src/stripeCheckout.js');
  assert.doesNotMatch(source, /disabled: submitting \|\| !checkoutState\.checkout\.canConfirm/,
    'a disabled button can never reach the message that explains why');
  assert.match(source, /Enter your card details to continue\./);
  assert.match(source, /role: 'alert'/);

  // A buyer whose card was filled in by Link saw "Some details are missing or
  // invalid" and no request was ever made, so nothing could say which field
  // Stripe still wanted. An empty form is the only case worth refusing.
  assert.match(source, /if \(elementEmpty\) \{/, 'only an empty form is refused');
  assert.doesNotMatch(source, /if \(!checkout\.canConfirm\) \{\s*const message = incompleteMessage\(\);/,
    'a filled form is sent to Stripe, which names the field it wants');
  assert.match(source, /Check the payment details above: the card number, expiry, security code, name or billing address/);

  // The banner and the spinner never share the screen.
  assert.match(source, /const visibleHint = submitting \? '' :/);
});

test('a stale payment form asks for a fresh one instead of showing a Stripe internal', async () => {
  const source = await read('src/stripeCheckout.js');
  assert.match(source, /RETURN_URL_CONFLICT/);
  assert.match(source, /This payment form was out of date, so Stripe did not take the payment/);
  assert.match(source, /onRestart\(friendly\)/, 'the buyer is handed a form that can charge');
});

test('a dead or expired payment session is replaced, not left on screen', async () => {
  const source = await read('src/stripeCheckout.js');
  assert.match(source, /RESTART_REASONS/);
  assert.match(source, /expired\|no such checkout/);
  assert.match(source, /Start A New Payment Form/);
  assert.match(source, /onLoadError/);

  const page = await read('src/paymentPage.js');
  assert.match(page, /onRestart: \(reason\) => \{/);
  assert.match(page, /clearStripeForm\(\);\n        if \(parentReady && !checkoutComplete\) void startCheckout\(\);/);
});

test('a failed confirmation is reported where an operator can read it', async () => {
  const source = await read('src/stripeCheckout.js');
  assert.match(source, /\/api\/payments\/checkout-error/);
  assert.match(source, /reportCheckoutProblem\('confirm'/);

  const router = await read('api/payments/[...path].js');
  assert.match(router, /'checkout-error': checkoutErrorHandler/);

  const billing = await read('src/server/billing.js');
  assert.match(billing, /export async function checkoutErrorHandler/);
  assert.match(billing, /eventType: 'payment\.checkout_failed'/);
  assert.match(billing, /requireAuthenticatedProfile\(req, \['parent'\]\)/);
});

test('the reported failure never carries card data or anything the buyer typed', async () => {
  const source = await read('src/stripeCheckout.js');
  const report = source.slice(source.indexOf('function reportCheckoutProblem'), source.indexOf('function CheckoutForm'));
  assert.match(report, /stage,/);
  assert.match(report, /code: problemCode\(error\) \|\| stage/);
  assert.doesNotMatch(report, /card|number|brand|last4|cvc/i);

  const billing = await read('src/server/billing.js');
  const handler = billing.slice(billing.indexOf('export async function checkoutErrorHandler'));
  assert.match(handler, /metadata: \{ stage, code, errorType: type \|\| null \}/);
});

test('the checkout session lets the element decide when an address is needed', () => {
  const params = buildStripeCheckoutSessionParams({
    attempt: { id: 'attempt-1', parent_user_id: 'parent-1', admin: {} },
    quote: {
      planId: 'premium',
      planName: 'Premium Learner',
      billingPeriod: 'monthly',
      currency: 'GBP',
      chargeCurrency: 'GBP',
      amountMinorUnits: 999,
      chargeAmountMinorUnits: 999,
    },
    origin: 'https://idilewa.com',
    stripeCustomerId: 'cus_test123',
    expiresAt: Math.floor(Date.now() / 1000) + 2400,
    paymentMethod: 'card',
  });
  assert.equal(params.billing_address_collection, 'auto');
  assert.equal(params.ui_mode, 'elements');
  assert.deepEqual(params.allowed_payment_method_types, ['card', 'link']);
  assert.deepEqual(params.managed_payments, { enabled: false });
  assert.equal(params.mode, 'subscription');
  assert.equal(params.line_items[0].price_data.unit_amount, 999);
});

test('the confirm call never sends a return URL the session already carries', async () => {
  const source = await read('src/stripeCheckout.js');
  // Stripe throws "You cannot provide returnUrl to confirm() when return_url was
  // already provided when creating the Checkout Session", which is what stopped
  // every card at the Pay button with the money never moving.
  // The session owns the return URL; the confirm call must carry none. The
  // constant below only recognises Stripe's refusal of a second one.
  const confirmCall = source.slice(source.indexOf('checkout.confirm('), source.indexOf('checkout.confirm(') + 60);
  assert.doesNotMatch(confirmCall, /returnUrl/i);
  assert.match(source, /checkout\.confirm\(\{ redirect: 'if_required' \}\)/);

  const params = buildStripeCheckoutSessionParams({
    attempt: { id: 'attempt-1', parent_user_id: 'parent-1', admin: {} },
    quote: {
      planId: 'premium',
      planName: 'Premium Learner',
      billingPeriod: 'monthly',
      currency: 'GBP',
      chargeCurrency: 'GBP',
      amountMinorUnits: 999,
      chargeAmountMinorUnits: 999,
    },
    origin: 'https://idilewa.com',
    stripeCustomerId: 'cus_test123',
    expiresAt: Math.floor(Date.now() / 1000) + 2400,
    paymentMethod: 'card',
  });
  // The session is the one place the return URL lives, so confirm() must not
  // repeat it and the redirect still lands on the payment page.
  assert.equal(
    params.return_url,
    'https://idilewa.com/payment.html?plan=premium&billing=monthly&currency=GBP&checkout=success&session_id={CHECKOUT_SESSION_ID}',
  );
});

test('a charged card is looked for again instead of being reported as a failure', async () => {
  const page = await read('src/paymentPage.js');
  assert.match(page, /CONFIRM_RETRY_DELAYS_MS = \[0, 1_500, 3_000, 5_000\]/);
  assert.match(page, /onComplete: \(\) => settleAfterConfirm\(session\.sessionId\)/);
  assert.match(page, /if \(status !== 'pending'\) return status;/);

  const billing = await read('src/server/billing.js');
  assert.match(billing, /export function sessionIsSettled\(session\)/);
  assert.match(billing, /if \(session\.status !== 'complete' \|\| !sessionIsSettled\(session\)\)/);
  assert.match(billing, /if \(!subscriptionId\) \{/);
});

test('the webhook retries while Stripe has not attached the subscription', async () => {
  const billing = await read('src/server/billing.js');
  const block = billing.slice(
    billing.indexOf("event.type === 'checkout.session.completed'"),
    billing.indexOf("event.type === 'checkout.session.async_payment_failed'"),
  );
  // A non-2xx answer is what makes Stripe deliver the event again, and that retry
  // is what activates the plan when the buyer has already closed the tab.
  assert.match(block, /sessionIsSettled\(session\) && !result\.subscriptionId/);
  assert.match(block, /throw new GuardianConsentError\(503/);

  // The event is only recorded after it has been processed, so a thrown error
  // leaves the delivery open for Stripe to send again.
  const handler = billing.slice(billing.indexOf('export async function webhookHandler'));
  assert.ok(handler.indexOf('await processStripeEvent(admin, stripe, event);')
    < handler.indexOf('await storeWebhookEvent(admin, event);'));
});

const ATTEMPT = {
  id: '5c1f9d1e-8c2a-4d1e-9a1e-0f1f8b6b1a11',
  parent_user_id: 'parent-1',
  plan: 'premium',
  billing_period: 'monthly',
  amount_minor_units: 999,
  currency: 'gbp',
  status: 'pending',
  stripe_checkout_session_id: 'cs_test_checkout',
  receipt_status: null,
};

function fulfilledSession(overrides = {}) {
  return {
    id: ATTEMPT.stripe_checkout_session_id,
    mode: 'subscription',
    status: 'complete',
    payment_status: 'paid',
    currency: 'gbp',
    amount_total: ATTEMPT.amount_minor_units,
    metadata: {
      payment_attempt_id: ATTEMPT.id,
      parent_user_id: ATTEMPT.parent_user_id,
      plan_id: ATTEMPT.plan,
      billing_period: ATTEMPT.billing_period,
      amount_minor_units: String(ATTEMPT.amount_minor_units),
    },
    subscription: null,
    ...overrides,
  };
}

/** A Supabase-shaped stand-in that records every write and answers null for the
 *  zoom_sessions lookup, which is the shape persistCompletedSession expects. */
function fakeAdmin() {
  const writes = [];
  const terminal = (table, payload) => ({
    eq: () => terminal(table, payload),
    in: () => terminal(table, payload),
    then: (resolve, reject) => {
      writes.push({ table, payload });
      return Promise.resolve({ error: null }).then(resolve, reject);
    },
  });
  return {
    writes,
    admin: {
      from(table) {
        const result = { data: table === 'payments' ? ATTEMPT : null, error: null };
        const query = {
          eq: () => query,
          in: () => query,
          maybeSingle: async () => result,
        };
        return {
          select: () => query,
          update: (payload) => terminal(table, payload),
        };
      },
    },
  };
}

test('a paid session with no subscription yet is saved as pending, never as failed', async () => {
  const { admin, writes } = fakeAdmin();
  const result = await persistCompletedSession(admin, {}, fulfilledSession());

  assert.equal(result.status, 'pending');
  const paymentWrite = writes.find((write) => write.table === 'payments');
  assert.equal(paymentWrite.payload.status, 'pending');
  // Nothing may be written that claims a subscription Stripe has not issued.
  assert.equal('stripe_subscription_id' in paymentWrite.payload, false);
  assert.equal(writes.some((write) => write.payload.status === 'succeeded'), false);
});

test('a session Stripe has not closed yet waits instead of scaring the buyer', async () => {
  const { admin, writes } = fakeAdmin();
  const result = await persistCompletedSession(admin, {}, fulfilledSession({ status: 'open', payment_status: 'unpaid' }));

  assert.equal(result.status, 'pending');
  assert.equal(writes.find((write) => write.table === 'payments').payload.status, 'pending');
});

test('an amount that does not match the order is still refused outright', async () => {
  const { admin } = fakeAdmin();
  await assert.rejects(
    () => persistCompletedSession(admin, {}, fulfilledSession({ amount_total: 1 })),
    /has not confirmed the expected payment/,
  );
});
