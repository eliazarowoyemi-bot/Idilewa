import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  getPaymentsOverview,
  normalizePaymentDays,
  paymentSince,
  publicParent,
  revenueByCurrency,
} from '../admin/server/payments.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const paymentsSource = await readFile(new URL('../admin/server/payments.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('payment ranges default to 30 days and stay bounded', () => {
  assert.equal(normalizePaymentDays(1), 1);
  assert.equal(normalizePaymentDays('7'), 7);
  assert.equal(normalizePaymentDays(30), 30);
  assert.equal(normalizePaymentDays(90), 90);
  assert.equal(normalizePaymentDays(2), 30);
  assert.equal(normalizePaymentDays('junk'), 30);
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(paymentSince(30, now), '2026-11-29T12:00:00.000Z');
});

test('revenue is grouped by currency and never mixed', () => {
  assert.deepEqual(revenueByCurrency([
    { currency: 'usd', amount_minor_units: 4900 },
    { currency: 'usd', amount_minor_units: 100 },
    { currency: 'gbp', amount_minor_units: 1299 },
    { currency: '', amount_minor_units: 999 },
  ]), [
    { currency: 'usd', amountMinorUnits: 5000 },
    { currency: 'gbp', amountMinorUnits: 1299 },
  ]);
});

test('payment parents stay minimal', () => {
  assert.deepEqual(publicParent({ id: 'p1', name: 'Parent Ada', role: 'parent', email: 'ada@example.com' }), {
    id: 'p1', name: 'Parent Ada', role: 'parent',
  });
  assert.equal(publicParent(null), null);
});

test('the payments API is finance-only, read-only and audited', () => {
  assert.match(apiSource, /path === 'payments'/);
  assert.match(apiSource, /getPaymentsOverview\(/);
  assert.match(apiSource, /authenticate\(req, \['super_admin', 'finance'\]\)/);
  assert.match(apiSource, /resourceType: 'payments'/);
  assert.doesNotMatch(paymentsSource, /stripe_|idempotency_key|checkout_session|payment_method|parent_email/i);
  assert.doesNotMatch(paymentsSource, /select=[^`]*\bemail\b/i);
});

test('the Payments screen is finance-only and hides card and Stripe data', () => {
  assert.match(frontendSource, /function Payments\(/);
  assert.match(frontendSource, /api\(`payments\?days=\$\{days\}`\)/);
  assert.match(frontendSource, /financeOnly: true/);
  assert.match(frontendSource, /Card details, Stripe identifiers and parent emails stay out/);
  assert.match(frontendSource, /Revenue by currency/);
  assert.match(frontendSource, /Recent payments/);
  assert.match(readme, /Phase 4 scope: Payments/);
  assert.match(readme, /GET \/api\/payments/);
});

test('the payments service assembles finance data without identifiers or emails', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const parent = { id: 'p1', name: 'Parent Ada', role: 'parent', email: 'ada@example.com' };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'profiles') {
      return new Response(JSON.stringify([parent]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'payments' && parsed.searchParams.get('select') === 'amount_minor_units,currency') {
      return new Response(JSON.stringify([{ currency: 'usd', amount_minor_units: 4900 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'payments' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{
        id: 'pay1', parent_user_id: 'p1', plan: 'premium', billing_period: 'monthly',
        amount_minor_units: 4900, currency: 'usd', status: 'succeeded', receipt_status: 'sent',
        paid_at: '2026-12-29T09:00:00.000Z', created_at: '2026-12-29T08:00:00.000Z',
        stripe_checkout_session_id: 'cs_secret', stripe_invoice_id: 'in_secret',
      }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'subscriptions' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{
        id: 'sub1', parent_user_id: 'p1', plan: 'premium', billing_period: 'monthly', currency: 'usd',
        status: 'active', current_period_end: '2027-01-29T09:00:00.000Z', cancel_at_period_end: false,
        created_at: '2026-12-29T08:00:00.000Z', updated_at: '2026-12-29T08:00:00.000Z', stripe_subscription_id: 'sub_secret',
      }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'payment.succeeded', occurred_at: '2026-12-29T09:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getPaymentsOverview({ days: 30 });
  assert.equal(result.stats.succeededPayments, 2);
  assert.equal(result.stats.pendingCheckouts, 2);
  assert.equal(result.stats.activeSubscriptions, 2);
  assert.equal(result.stats.revenueSampled, true);
  assert.deepEqual(result.stats.revenueByCurrency, [{ currency: 'usd', amountMinorUnits: 4900 }]);
  assert.equal(result.payments[0].parent.name, 'Parent Ada');
  assert.equal(result.payments[0].parent.email, undefined);
  assert.equal(result.payments[0].stripeCheckoutSessionId, undefined);
  assert.equal(result.payments[0].amountMinorUnits, 4900);
  assert.equal(result.subscriptions[0].status, 'active');
  assert.equal(result.subscriptions[0].stripeSubscriptionId, undefined);
  assert.equal(result.activity[0].event_type, 'payment.succeeded');
  assert.ok(requests.some((request) => request.includes('payments') && request.includes('status=eq.succeeded')));
});
