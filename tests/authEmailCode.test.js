import assert from 'node:assert/strict';
import test from 'node:test';
import authHandler from '../api/auth/welcome.js';
import { createAuthCodeEmail } from '../src/server/authCodeEmail.js';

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

test('auth code email templates validate codes and explain each purpose', () => {
  const recovery = createAuthCodeEmail({ code: '123456', purpose: 'recovery' });
  assert.match(recovery.subject, /Reset your Idilewa password/);
  assert.throws(() => createAuthCodeEmail({ code: '<script>', purpose: 'recovery' }));
  assert.throws(() => createAuthCodeEmail({ code: '123456', purpose: 'signin' }));
});

test('auth code endpoint validates methods and malformed requests', async () => {
  const methodResponse = createResponse();
  await authHandler({ method: 'GET', headers: {}, query: { action: 'email-code' } }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.headers.Allow, 'POST');

  const invalidEmailResponse = createResponse();
  await authHandler({
    method: 'POST',
    headers: {},
    query: { action: 'email-code' },
    body: { email: 'not-an-email', purpose: 'signup' },
  }, invalidEmailResponse);
  assert.equal(invalidEmailResponse.statusCode, 400);

  const invalidPurposeResponse = createResponse();
  await authHandler({
    method: 'POST',
    headers: {},
    query: { action: 'email-code' },
    body: { email: 'learner@example.com', purpose: 'admin' },
  }, invalidPurposeResponse);
  assert.equal(invalidPurposeResponse.statusCode, 400);
  const disabledAdultCodeResponse = createResponse();
  await authHandler({
    method: 'POST',
    headers: {},
    query: { action: 'email-code' },
    body: { email: 'adult@example.com', purpose: 'signin' },
  }, disabledAdultCodeResponse);
  assert.equal(disabledAdultCodeResponse.statusCode, 400);
});

test('password recovery email is sent by Supabase Auth for the account email', async () => {
  const envNames = [
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'GUARDIAN_TOKEN_SECRET',
  ];
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const requests = [];
  delete process.env.SUPABASE_SECRET_KEY;
  process.env.SUPABASE_URL = 'https://test-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url, body, headers: init.headers });
    if (url.includes('/rpc/guardian_rate_limit')) {
      return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === 'https://test-project.supabase.co/auth/v1/recover') {
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Unexpected request URL: ${url}`);
  };

  try {
    const response = createResponse();
    await authHandler({
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.25' },
      query: { action: 'email-code' },
      body: { email: 'Learner@example.com', purpose: 'recovery' },
    }, response);

    assert.equal(response.statusCode, 202);
    assert.equal(response.body.message, 'If the account exists and needs a code, an email will be sent.');
    const recoveryRequest = requests.find(({ url }) => url === 'https://test-project.supabase.co/auth/v1/recover');
    assert.ok(recoveryRequest, 'Supabase Auth should send the recovery email');
    assert.deepEqual(recoveryRequest.body, { email: 'learner@example.com' });
    assert.equal(recoveryRequest.headers.Authorization, 'Bearer test-service-role-key');
    assert.equal(requests.some(({ url }) => url.includes('/api.brevo.com')), false);
    assert.equal(requests.some(({ url }) => url.includes('/auth/v1/admin/generate_link')), false);
    assert.equal(JSON.stringify(response.body).includes('123456'), false);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
  }
});
