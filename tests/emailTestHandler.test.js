import assert from 'node:assert/strict';
import test from 'node:test';
import emailTestHandler from '../src/server/emailTestHandler.js';

function createResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end(payload) { this.body = payload; return this; },
  };
}

test('email test endpoint refuses a caller with no secret and no session', async () => {
  const response = createResponse();
  await emailTestHandler({ method: 'POST', headers: {}, body: {} }, response);
  assert.equal(response.statusCode, 401);
});

test('email test endpoint sends one message through the Brevo REST API when the secret matches', async () => {
  const originalFetch = globalThis.fetch;
  const previousSecret = process.env.EMAIL_TEST_SECRET;
  const requests = [];
  process.env.EMAIL_TEST_SECRET = 'test-email-secret-value';
  globalThis.fetch = async (input, init = {}) => {
    requests.push({ url: String(input), headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ messageId: 'test-message-id' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const response = createResponse();
    await emailTestHandler({
      method: 'POST',
      headers: { 'x-email-test-secret': 'test-email-secret-value' },
      body: { to: 'parent@example.com' },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.match(response.body.message, /parent@example\.com/);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(requests[0].headers.get('api-key'), 'test-brevo-api-key');
    assert.deepEqual(requests[0].body.to, [{ email: 'parent@example.com' }]);
    assert.equal(requests[0].body.subject, 'Idilewa email test');
  } finally {
    globalThis.fetch = originalFetch;
    if (previousSecret === undefined) delete process.env.EMAIL_TEST_SECRET;
    else process.env.EMAIL_TEST_SECRET = previousSecret;
  }
});

test('email test endpoint rejects a wrong secret', async () => {
  const previousSecret = process.env.EMAIL_TEST_SECRET;
  process.env.EMAIL_TEST_SECRET = 'test-email-secret-value';
  try {
    const response = createResponse();
    await emailTestHandler({
      method: 'POST',
      headers: { 'x-email-test-secret': 'wrong-value' },
      body: { to: 'parent@example.com' },
    }, response);
    assert.equal(response.statusCode, 401);
  } finally {
    if (previousSecret === undefined) delete process.env.EMAIL_TEST_SECRET;
    else process.env.EMAIL_TEST_SECRET = previousSecret;
  }
});
