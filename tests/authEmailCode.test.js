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

function useRecoveryEnv() {
  const envNames = [
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'GUARDIAN_TOKEN_SECRET',
    'APP_BASE_URL',
    'VERCEL_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
  ];
  const previous = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  delete process.env.SUPABASE_SECRET_KEY;
  delete process.env.VERCEL_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  process.env.SUPABASE_URL = 'https://test-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  process.env.APP_BASE_URL = 'https://idilewa.com';
  return () => {
    for (const name of envNames) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  };
}

function installFetch({ linkResponse, brevoStatus = 201, recoverStatus = 200 }) {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url, body, headers: init.headers });
    if (url.includes('/rpc/guardian_rate_limit')) {
      return new Response('true', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('/auth/v1/admin/generate_link')) {
      return linkResponse();
    }
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      return new Response(JSON.stringify({ messageId: 'test' }), { status: brevoStatus });
    }
    if (url.includes('/auth/v1/recover')) {
      return new Response('{}', { status: recoverStatus });
    }
    throw new Error(`Unexpected request URL: ${url}`);
  };
  return { requests, restore: () => { globalThis.fetch = originalFetch; } };
}

const recoveryLinkPayload = () => new Response(JSON.stringify({
  action_link: 'https://test-project.supabase.co/auth/v1/verify?token=abc&type=recovery',
  email_otp: '481920',
  hashed_token: 'hashed-token-abc',
  redirect_to: 'https://idilewa.com/auth-callback.html?type=recovery',
  verification_type: 'recovery',
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

test('password recovery mints a Supabase code and delivers it with Brevo', async () => {
  const restoreEnv = useRecoveryEnv();
  const { requests, restore } = installFetch({ linkResponse: recoveryLinkPayload });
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

    const linkRequest = requests.find(({ url }) => url.includes('/auth/v1/admin/generate_link'));
    assert.ok(linkRequest, 'the recovery token should be minted by Supabase Auth');
    assert.equal(linkRequest.body.email, 'learner@example.com');
    assert.equal(linkRequest.body.type, 'recovery');
    assert.equal(linkRequest.body.redirectTo, 'https://idilewa.com/auth-callback.html?type=recovery');

    const brevoRequest = requests.find(({ url }) => url.includes('api.brevo.com'));
    assert.ok(brevoRequest, 'the code email should be delivered by Brevo');
    assert.equal(brevoRequest.body.to[0].email, 'learner@example.com');
    assert.match(brevoRequest.body.htmlContent, /481920/);
    assert.match(brevoRequest.body.htmlContent, /auth-callback\.html\?type=recovery&amp;token_hash=hashed-token-abc/);
    assert.equal(requests.some(({ url }) => url.includes('/auth/v1/recover')), false);
  } finally {
    restore();
    restoreEnv();
  }
});

test('an unknown address is answered like a known one and sends nothing', async () => {
  const restoreEnv = useRecoveryEnv();
  const { requests, restore } = installFetch({
    linkResponse: () => new Response(JSON.stringify({
      code: 404,
      error_code: 'user_not_found',
      msg: 'User not found',
    }), { status: 404, headers: { 'Content-Type': 'application/json' } }),
  });
  try {
    const response = createResponse();
    await authHandler({
      method: 'POST',
      headers: {},
      query: { action: 'email-code' },
      body: { email: 'stranger@example.com', purpose: 'recovery' },
    }, response);

    assert.equal(response.statusCode, 202);
    assert.equal(requests.some(({ url }) => url.includes('api.brevo.com')), false);
    assert.equal(requests.some(({ url }) => url.includes('/auth/v1/recover')), false);
  } finally {
    restore();
    restoreEnv();
  }
});

test('recovery falls back to the Supabase email when a link cannot be minted', async () => {
  const restoreEnv = useRecoveryEnv();
  const { requests, restore } = installFetch({
    linkResponse: () => new Response(JSON.stringify({ code: 500, msg: 'unexpected_failure' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    }),
  });
  try {
    const response = createResponse();
    await authHandler({
      method: 'POST',
      headers: {},
      query: { action: 'email-code' },
      body: { email: 'learner@example.com', purpose: 'recovery' },
    }, response);

    assert.equal(response.statusCode, 202);
    const recoverRequest = requests.find(({ url }) => url.includes('/auth/v1/recover'));
    assert.ok(recoverRequest, 'the Supabase recovery email should be the fallback');
    assert.deepEqual(recoverRequest.body, {
      email: 'learner@example.com',
      redirect_to: 'https://idilewa.com/auth-callback.html?type=recovery',
    });
  } finally {
    restore();
    restoreEnv();
  }
});

test('a Brevo rejection is reported as a delivery failure, not a success', async () => {
  const restoreEnv = useRecoveryEnv();
  const { restore } = installFetch({ linkResponse: recoveryLinkPayload, brevoStatus: 400 });
  try {
    const response = createResponse();
    await authHandler({
      method: 'POST',
      headers: {},
      query: { action: 'email-code' },
      body: { email: 'learner@example.com', purpose: 'recovery' },
    }, response);

    assert.equal(response.statusCode, 502);
    assert.match(response.body.error, /could not be sent/i);
  } finally {
    restore();
    restoreEnv();
  }
});

test('the recovery email offers both a code and a one-tap link', () => {
  const email = createAuthCodeEmail({
    code: '481920',
    purpose: 'recovery',
    linkUrl: 'https://idilewa.com/auth-callback.html?type=recovery&token_hash=abc',
  });
  assert.match(email.text, /481920/);
  assert.match(email.text, /https:\/\/idilewa\.com\/auth-callback\.html\?type=recovery&token_hash=abc/);
  assert.match(email.html, /Choose a new password/);

  const withoutLink = createAuthCodeEmail({ code: '481920', purpose: 'recovery', linkUrl: 'javascript:alert(1)' });
  assert.equal(withoutLink.html.includes('javascript:'), false);
});
