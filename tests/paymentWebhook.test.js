import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import Stripe from 'stripe';
import test from 'node:test';

const webhookSecret = 'whsec_test_only_webhook_secret';
process.env.STRIPE_SECRET_KEY = 'sk_test_localwebhookvalidation';
process.env.STRIPE_WEBHOOK_SECRET = webhookSecret;
process.env.SUPABASE_URL = 'https://test-project.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.ZOOM_ACCOUNT_ID = 'test-zoom-account-id';
process.env.ZOOM_CLIENT_ID = 'test-zoom-client-id';
process.env.ZOOM_CLIENT_SECRET = 'test-zoom-client-secret';

const { default: webhookHandler, config } = await import('../api/payments/webhook.js');
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('Stripe webhook route preserves the raw request body', () => {
  assert.equal(config.api.bodyParser, false);
});

test('Stripe webhook rejects parsed bodies before signature verification', async () => {
  const response = createResponse();
  await webhookHandler({
    method: 'POST',
    headers: { 'stripe-signature': 'unused' },
    body: { id: 'evt_test' },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /unparsed request body/);
});

test('Stripe webhook rejects an invalid signature without making external requests', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('Unexpected request before signature verification.');
  };

  try {
    const response = createResponse();
    await webhookHandler({
      method: 'POST',
      headers: { 'stripe-signature': 'invalid-signature' },
      body: Buffer.from(JSON.stringify({ id: 'evt_test_invalid_signature' })),
    }, response);

    assert.equal(response.statusCode, 400);
    assert.match(response.body.error, /signature is invalid/);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Stripe webhook acknowledges a duplicate verified event without reprocessing it', async () => {
  const event = {
    id: 'evt_test_already_processed',
    object: 'event',
    type: 'payment_intent.succeeded',
    data: { object: { id: 'pi_test' } },
  };
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: webhookSecret,
  });
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    requests.push({ url, method: init.method });
    if (url.includes('/rest/v1/billing_webhook_events')) {
      return new Response(JSON.stringify({ event_id: event.id }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error('Unexpected request during duplicate event handling.');
  };

  try {
    const response = createResponse();
    await webhookHandler({
      method: 'POST',
      headers: { 'stripe-signature': signature },
      body: Buffer.from(payload),
    }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { received: true, duplicate: true });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'GET');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('webhook startup reports all missing provider secrets without printing values', () => {
  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    "await import('./api/payments/webhook.js')",
  ], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      DOTENV_CONFIG_PATH: path.resolve('tests', '.env-not-loaded'),
      ZOOM_ACCOUNT_ID: '',
      ZOOM_CLIENT_ID: '',
      ZOOM_CLIENT_SECRET: '',
      BREVO_API_KEY: '',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
    },
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /ZOOM_ACCOUNT_ID/);
  assert.match(result.stderr, /ZOOM_CLIENT_ID/);
  assert.match(result.stderr, /ZOOM_CLIENT_SECRET/);
  assert.match(result.stderr, /BREVO_API_KEY/);
  assert.match(result.stderr, /STRIPE_SECRET_KEY/);
  assert.match(result.stderr, /STRIPE_WEBHOOK_SECRET/);
  assert.doesNotMatch(result.stderr, /test-service-role-key|whsec_test_only_webhook_secret/);
});
