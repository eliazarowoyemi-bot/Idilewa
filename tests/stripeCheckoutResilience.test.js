import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { buildStripeCheckoutSessionParams } from '../src/server/billing.js';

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
  assert.match(source, /if \(!checkout\.canConfirm\)/);
  assert.match(source, /Enter your card details to continue\./);
  assert.match(source, /role: 'alert'/);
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
