import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  HISTORY_ENDPOINT,
  amountLabel,
  dateLabel,
  fetchPaymentHistory,
  historyMarkup,
  paidTotals,
  paymentStatusCopy,
  paymentViews,
  planLabel,
  receiptMarkup,
} from '../src/paymentHistory.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const payment = (overrides = {}) => ({
  id: 'pay-1',
  plan: 'family',
  billing_period: 'monthly',
  amount_minor_units: 1299,
  currency: 'gbp',
  status: 'succeeded',
  paid_at: '2027-01-02T10:00:00.000Z',
  created_at: '2027-01-02T09:58:00.000Z',
  ...overrides,
});

test('a payment status is never guessed as paid', () => {
  assert.deepEqual(paymentStatusCopy('succeeded'), { label: 'Paid', tone: 'paid' });
  assert.deepEqual(paymentStatusCopy('SUCCEEDED'), { label: 'Paid', tone: 'paid' });
  assert.deepEqual(paymentStatusCopy('pending'), { label: 'Pending', tone: 'waiting' });
  assert.deepEqual(paymentStatusCopy('creating'), { label: 'Pending', tone: 'waiting' });
  assert.deepEqual(paymentStatusCopy('failed'), { label: 'Failed', tone: 'failed' });
  assert.deepEqual(paymentStatusCopy('cancelled'), { label: 'Cancelled', tone: 'failed' });
  assert.deepEqual(paymentStatusCopy('expired'), { label: 'Expired', tone: 'failed' });
  // A status the page has never met must not read as money received.
  assert.equal(paymentStatusCopy('mystery').tone, 'waiting');
  assert.equal(paymentStatusCopy('').label, 'In progress');
  assert.equal(paymentStatusCopy(null).tone, 'waiting');
});

test('amounts are formatted in the currency the card was charged in', () => {
  assert.equal(amountLabel(1299, 'gbp'), '£12.99');
  assert.equal(amountLabel(1299, 'GBP'), '£12.99');
  assert.equal(amountLabel(1200, 'usd'), '$12');
  // A zero-decimal currency has no pennies to show.
  assert.equal(amountLabel(1950, 'jpy'), '¥1,950');
  assert.equal(amountLabel(1299, 'xyz'), '', 'an unknown currency is not printed as a number');
  assert.equal(amountLabel(-1, 'gbp'), '');
  assert.equal(amountLabel(12.5, 'gbp'), '');
});

test('dates are read as calendar days, not as a local clock', () => {
  assert.equal(dateLabel('2027-01-02T23:30:00.000Z'), '2 January 2027');
  assert.equal(dateLabel('2027-12-31T00:00:00.000Z'), '31 December 2027');
  assert.equal(dateLabel(''), '');
  assert.equal(dateLabel('not a date'), '');
  assert.equal(dateLabel(null), '');
});

test('plan and period names come from the billing catalogue', () => {
  assert.equal(planLabel('family'), 'Family Plus');
  assert.equal(planLabel('premium'), 'Premium Learner');
  assert.equal(planLabel('unknown'), 'Plan');
});

test('the newest payment is first, whatever order the server sent', () => {
  const views = paymentViews([
    payment({ id: 'old', paid_at: '2026-12-01T10:00:00.000Z' }),
    payment({ id: 'new', paid_at: '2027-01-02T10:00:00.000Z' }),
    payment({ id: 'mid', paid_at: '2026-12-20T10:00:00.000Z' }),
  ]);
  assert.deepEqual(views.map((view) => view.id), ['new', 'mid', 'old']);
  assert.equal(views[0].plan, 'Family Plus');
  assert.equal(views[0].period, 'Monthly');
  assert.equal(views[0].amount, '£12.99');
  assert.equal(views[0].status, 'Paid');
  assert.equal(views[0].paid, true);
  assert.equal(paymentViews(null).length, 0);
  assert.equal(paymentViews(undefined).length, 0);
});

test('a total is kept per currency and never adds pounds to dollars', () => {
  const views = paymentViews([
    payment({ id: 'a', amount_minor_units: 1299, currency: 'gbp' }),
    payment({ id: 'b', amount_minor_units: 999, currency: 'gbp' }),
    payment({ id: 'c', amount_minor_units: 4900, currency: 'usd' }),
    payment({ id: 'd', amount_minor_units: 5000, currency: 'usd', status: 'failed' }),
  ]);
  const totals = paidTotals(views);
  assert.equal(totals.length, 2);
  assert.deepEqual(totals.find((entry) => entry.currency === 'GBP').label, '£22.98');
  assert.deepEqual(totals.find((entry) => entry.currency === 'USD').label, '$49');
});

test('a receipt shows the payment that was just taken', () => {
  const [view] = paymentViews([payment()]);
  const markup = receiptMarkup(view);
  assert.match(markup, /class="ph-receipt" data-tone="paid"/);
  assert.match(markup, /£12\.99/);
  assert.match(markup, /Family Plus · Monthly · 2 January 2027/);
  assert.equal(receiptMarkup(null), '');
});

test('the dialog answers every state with words, never an empty box', () => {
  assert.match(historyMarkup({ loading: true }), /Loading your payment history/);
  assert.match(historyMarkup({ payments: [] }), /No payments yet/);

  const failed = historyMarkup({ error: 'Your payment history could not be loaded.' });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /data-ph-retry/);
  assert.match(failed, /Try again/);
});

test('the list marks the payment just paid and escapes what it prints', () => {
  const markup = historyMarkup({
    payments: [
      payment({ id: 'new' }),
      payment({ id: 'old', paid_at: '2026-12-01T10:00:00.000Z', status: 'failed' }),
    ],
    highlightId: 'new',
  });
  assert.match(markup, /class="ph-receipt"/, 'the receipt sits above the list');
  assert.match(markup, /aria-current="true"/);
  assert.match(markup, /Paid so far <strong>£12\.99<\/strong>/);
  assert.match(markup, /data-tone="failed"/);
  assert.match(markup, /Expired|Failed/);

  const escaped = historyMarkup({ error: '<img src=x onerror=alert(1)>' });
  assert.doesNotMatch(escaped, /<img/);
  assert.match(escaped, /&lt;img/);
});

test('the history is asked for with the parent bearer token', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({ payments: [payment()], subscriptions: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const data = await fetchPaymentHistory(async () => 'parent-token');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, HISTORY_ENDPOINT);
    assert.equal(calls[0].url, '/api/payments/history');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer parent-token');
    assert.equal(calls[0].options.cache, 'no-store');
    assert.equal(data.payments.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a refused history request explains itself instead of showing an empty list', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Sign in to see your payments.' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
  try {
    await assert.rejects(() => fetchPaymentHistory(async () => ''), /Sign in to see your payments\./);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the payment page opens the history on the same page it was paid on', async () => {
  const html = await read('payment.html');
  const page = await read('src/paymentPage.js');

  assert.match(html, /<dialog class="ph-dialog" id="paymentHistoryDialog"/);
  assert.match(html, /id="paymentHistoryBody"/);
  assert.match(html, /id="paymentHistoryBtn"[^>]*data-ph-open[^>]*hidden/);
  assert.match(html, /aria-label="Close payment history"/);
  assert.match(html, /Open family dashboard/);

  assert.match(page, /import \{ dateLabel, initPaymentHistory \} from '\.\/paymentHistory\.js'/);
  assert.match(page, /const paymentHistory = initPaymentHistory\(\{ getToken: sessionToken \}\)/);
  // A confirmed payment answers with the receipt and the list, not a line of text.
  assert.match(page, /paymentHistory\.open\(\{ highlightNewest: true, fallback: paidReceiptFallback\(\) \}\)/);
  assert.match(page, /paymentHistory\.setAvailable\(isParent\)/, 'the trigger is offered to a signed-in parent only');
  assert.match(page, /paymentHistory\.setAvailable\(false\)/, 'a guest and a reload start hidden');
});

test('the history endpoint is one the server already serves, for the signed-in parent only', async () => {
  const router = await read('api/payments/[...path].js');
  const billing = await read('src/server/billing.js');

  assert.match(router, /history: historyHandler/);
  assert.match(router, /guardApiRequest\(req, res, \{[\s\S]*?scope: 'payments'/);

  const handler = billing.slice(billing.indexOf('export async function historyHandler'), billing.indexOf('export async function cancelSubscriptionHandler'));
  assert.match(handler, /requireAuthenticatedProfile\(req, \['parent'\]\)/);
  assert.match(handler, /\.eq\('parent_user_id', profile\.id\)/, 'a parent reads their own payments and nobody else\'s');
  assert.match(handler, /amount_minor_units/, 'the amount the card was charged is part of the receipt');
  assert.match(handler, /currency/);
  assert.doesNotMatch(handler, /stripe_checkout_session_id|stripe_subscription_id|stripe_invoice_id/, 'provider identifiers never leave the server');
});

test('the receipt uses the page palette and keeps its controls tappable', async () => {
  const css = await read('styles/subscription-pages.css');
  assert.match(css, /\.ph-dialog::backdrop/);
  assert.match(css, /\.ph-trigger \{[^}]*min-height: 44px/);
  assert.match(css, /\.ph-btn \{[^}]*min-height: 44px/);
  assert.match(css, /\.ph-row__amount \{[^}]*tabular-nums/);
  assert.doesNotMatch(css, /\.ph-[^{]*!important/);
});
