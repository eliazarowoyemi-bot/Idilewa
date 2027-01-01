import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { zoomWebhookHandler } from '../src/server/zoomWebhook.js';

const secret = 'w'.repeat(48);

/** A request whose body is already available, so no event loop dance is needed. */
function request(body, { timestamp = Math.floor(Date.now() / 1000), signature, headers = {} } = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    method: 'POST',
    headers: {
      'x-zm-request-timestamp': String(timestamp),
      'x-zm-signature': signature ?? `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${raw}`).digest('hex')}`,
      ...headers,
    },
    on(event, callback) {
      if (event === 'data') callback(Buffer.from(raw));
      if (event === 'end') callback();
      return this;
    },
  };
}

function unsignedRequest(body = '{}') {
  const req = request(body);
  delete req.headers['x-zm-signature'];
  return req;
}

function createResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

function withSecret(run) {
  const previous = process.env.ZOOM_WEBHOOK_SECRET_KEY;
  process.env.ZOOM_WEBHOOK_SECRET_KEY = secret;
  return Promise.resolve(run()).finally(() => {
    if (previous === undefined) delete process.env.ZOOM_WEBHOOK_SECRET_KEY;
    else process.env.ZOOM_WEBHOOK_SECRET_KEY = previous;
  });
}

test('Zoom can validate the endpoint before it will subscribe', async () => {
  const response = createResponse();
  await withSecret(() => zoomWebhookHandler(
    request({ event: 'endpoint.url_validation', payload: { plainToken: 'plain-token-value' } }),
    response,
  ));
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.plainToken, 'plain-token-value');
  assert.equal(
    response.body.encryptedToken,
    createHmac('sha256', secret).update('plain-token-value').digest('hex'),
    'the answer is the HMAC Zoom expects',
  );
});

test('a validation request without a token is refused', async () => {
  const response = createResponse();
  await withSecret(() => zoomWebhookHandler(request({ event: 'endpoint.url_validation', payload: {} }), response));
  assert.equal(response.statusCode, 400);
});

test('only Zoom can post to the webhook', async () => {
  const missing = createResponse();
  await withSecret(() => zoomWebhookHandler(unsignedRequest(), missing));
  assert.equal(missing.statusCode, 401);
  assert.equal(missing.body.error, 'Missing Zoom signature.');

  const forged = createResponse();
  await withSecret(() => zoomWebhookHandler(
    request({ event: 'recording.completed', payload: {} }, { signature: `v0=${'0'.repeat(64)}` }),
    forged,
  ));
  assert.equal(forged.statusCode, 401);
  assert.equal(forged.body.error, 'Invalid Zoom signature.');

  const stale = createResponse();
  await withSecret(() => zoomWebhookHandler(
    request({ event: 'recording.completed', payload: {} }, { timestamp: Math.floor(Date.now() / 1000) - 3_600 }),
    stale,
  ));
  assert.equal(stale.statusCode, 401);
  assert.equal(stale.body.error, 'Stale Zoom request.');
});

test('the webhook refuses to run without a secret configured', async () => {
  const previousKey = process.env.ZOOM_WEBHOOK_SECRET_KEY;
  const previousToken = process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
  delete process.env.ZOOM_WEBHOOK_SECRET_KEY;
  delete process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
  const response = createResponse();
  try {
    await zoomWebhookHandler(request({ event: 'endpoint.url_validation', payload: { plainToken: 'x' } }), response);
  } finally {
    if (previousKey !== undefined) process.env.ZOOM_WEBHOOK_SECRET_KEY = previousKey;
    if (previousToken !== undefined) process.env.ZOOM_WEBHOOK_SECRET_TOKEN = previousToken;
  }
  assert.equal(response.statusCode, 503);
});

test('the webhook is POST only', async () => {
  const response = createResponse();
  await zoomWebhookHandler({ method: 'GET', headers: {} }, response);
  assert.equal(response.statusCode, 405);
});

test('the public webhook URL reaches this handler', async () => {
  const rewrites = new Map((JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))).rewrites
    .map(({ source, destination }) => [source, destination]));
  assert.equal(rewrites.get('/api/zoom/webhook'), '/api/payments/webhook?provider=zoom');

  const dispatcher = await readFile(new URL('../api/payments/webhook.js', import.meta.url), 'utf8');
  assert.match(dispatcher, /provider=zoom/);
  assert.match(dispatcher, /zoomWebhookHandler\(req, res\)/);
});
