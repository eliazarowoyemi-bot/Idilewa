import assert from 'node:assert/strict';
import test from 'node:test';
import welcomeHandler from '../api/auth/welcome.js';
import { createChildLoginCodeEmail, createWelcomeEmail } from '../src/server/welcomeEmail.js';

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

test('welcome endpoint rejects unsupported methods and malformed account ids', async () => {
  const methodResponse = createResponse();
  await welcomeHandler({ method: 'GET', headers: {} }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.headers.Allow, 'POST');

  const bodyResponse = createResponse();
  await welcomeHandler({ method: 'POST', headers: {}, body: { userId: 'not-a-uuid' } }, bodyResponse);
  assert.equal(bodyResponse.statusCode, 400);
});

test('welcome endpoint distinguishes an unknown account from admin-key failure', async () => {
  const envNames = [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'APP_BASE_URL',
    'IDILEWA_BREVO',
    'BREVO_FROM_EMAIL',
    'BREVO_FROM_NAME',
  ];
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  process.env.SUPABASE_URL = 'https://test-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.APP_BASE_URL = 'https://www.idilewa.com';
  process.env.IDILEWA_BREVO = 'test-brevo-key';
  process.env.BREVO_FROM_EMAIL = 'no-reply@idilewa.com';
  console.error = () => {};

  try {
    globalThis.fetch = async () => new Response(
      JSON.stringify({ code: 'user_not_found', message: 'User not found' }),
      { status: 404 }
    );
    const missingResponse = createResponse();
    await welcomeHandler({
      method: 'POST',
      headers: {},
      body: { userId: '550e8400-e29b-41d4-a716-446655440000' },
    }, missingResponse);
    assert.equal(missingResponse.statusCode, 410);

    globalThis.fetch = async () => new Response(
      JSON.stringify({ code: 'bad_jwt', message: 'Invalid JWT' }),
      { status: 401 }
    );
    const rejectedKeyResponse = createResponse();
    await welcomeHandler({
      method: 'POST',
      headers: {},
      body: { userId: '550e8400-e29b-41d4-a716-446655440000' },
    }, rejectedKeyResponse);
    assert.equal(rejectedKeyResponse.statusCode, 503);
    assert.equal(rejectedKeyResponse.body.error, 'Welcome email delivery is temporarily unavailable.');
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    for (const name of envNames) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
  }
});

test('welcome endpoint sends through Brevo to the verified account email', async () => {
  const envNames = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'APP_BASE_URL'];
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const requests = [];
  Object.assign(process.env, {
    SUPABASE_URL: 'https://test-project.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    APP_BASE_URL: 'https://www.idilewa.com',
  });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url, body, headers: init.headers });
    if (url.includes('/auth/v1/admin/users/')) {
      return new Response(JSON.stringify({
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          email: 'new-user@example.com',
          created_at: new Date().toISOString(),
          user_metadata: { name: 'Ayo' },
        },
      }), { status: 200 });
    }
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      return new Response(JSON.stringify({ messageId: 'test-email-id' }), { status: 201 });
    }
    throw new Error(`Unexpected request URL: ${url}`);
  };

  try {
    const response = createResponse();
    await welcomeHandler({
      method: 'POST',
      headers: {},
      body: { userId: '550e8400-e29b-41d4-a716-446655440000' },
    }, response);
    assert.equal(response.statusCode, 202);
    const brevoRequest = requests.find(({ url }) => url === 'https://api.brevo.com/v3/smtp/email');
    assert.ok(brevoRequest);
    assert.equal(brevoRequest.headers.get('api-key'), 'test-brevo-api-key');
    assert.deepEqual(brevoRequest.body.to, [{ email: 'new-user@example.com' }]);
    assert.match(brevoRequest.body.htmlContent, /Welcome, Ayo\./);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
  }
});

test('welcome email includes a clear sign-in action and matching plain text', () => {
  const email = createWelcomeEmail({
    name: 'Ayo',
    loginUrl: 'https://www.idilewa.com/#/login?mode=signin',
  });

  assert.match(email.subject, /Welcome to Idilewa/);
  assert.match(email.html, /idilewa-mark\.png/);
  assert.match(email.html, /Ìdíléwa[\s\S]*Our Language\. Our Future\./);
  assert.match(email.html, /Welcome, Ayo\./);
  assert.match(email.html, /href="https:\/\/www\.idilewa\.com\/#\/login\?mode=signin"/);
  assert.match(email.html, /Four ways to begin/);
  assert.match(email.text, /FOUR WAYS TO BEGIN/);
  for (const section of ['Learn a language', 'Listen, speak and explore', 'Discover stories and culture', 'Create with code']) {
    assert.match(email.html, new RegExp(section));
    assert.match(email.text, new RegExp(section));
  }
  assert.match(email.text, /https:\/\/www\.idilewa\.com\/#\/login\?mode=signin/);
  assert.match(email.html, /<!doctype html>/i);
});

test('welcome email escapes user-controlled name and URL values', () => {
  const email = createWelcomeEmail({
    name: '<img src=x onerror=alert(1)>',
    loginUrl: 'https://www.idilewa.com/#/login?mode=signin&a=1&b="2"',
  });

  assert.doesNotMatch(email.html, /<img src=x/);
  assert.match(email.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(email.html, /&amp;b=&quot;2&quot;/);
});

test('child login-code email uses the requested template and escapes the parent name', () => {
  const email = createChildLoginCodeEmail({
    parentName: 'Ayo <Parent>',
    loginCode: '004219',
  });

  assert.equal(email.subject, 'Welcome to Ìdíléwa! Your child’s login code is ready 🎉');
  assert.equal(email.text, `Hello Ayo <Parent>,

Welcome to Ìdíléwa—a place for your family to explore African languages, culture and learning together.

Your child’s account is ready. Use the code below to help them sign in and begin their learning adventure:

004219

Please keep this code safe and share it only with your child. They’ll need it to access their account.

Ready to begin? Sign in and choose the first language or activity for your child to explore.

Happy learning!

The Ìdíléwa team
Èdè wa, àṣà wa, ìdílé wa.`);
  assert.match(email.html, /Hello Ayo &lt;Parent&gt;,/);
  assert.match(email.html, />004219</);
  assert.throws(() => createChildLoginCodeEmail({ parentName: 'Ayo', loginCode: '12345' }));
});

test('welcome email still sends when APP_BASE_URL is not set on the deployment', async () => {
  const envNames = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'APP_BASE_URL', 'VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL'];
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const requests = [];
  process.env.SUPABASE_URL = 'https://test-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  delete process.env.APP_BASE_URL;
  delete process.env.VERCEL_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    requests.push({ url, body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/auth/v1/admin/users/')) {
      return new Response(JSON.stringify({
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          email: 'new-user@example.com',
          created_at: new Date().toISOString(),
          user_metadata: { name: 'Ayo' },
        },
      }), { status: 200 });
    }
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      return new Response(JSON.stringify({ messageId: 'test-email-id' }), { status: 201 });
    }
    throw new Error(`Unexpected request URL: ${url}`);
  };

  try {
    const response = createResponse();
    await welcomeHandler({
      method: 'POST',
      headers: {},
      body: { userId: '550e8400-e29b-41d4-a716-446655440000' },
    }, response);

    assert.equal(response.statusCode, 202);
    const brevo = requests.find(({ url }) => url.includes('api.brevo.com'));
    assert.ok(brevo, 'the welcome email must still be sent');
    assert.match(brevo.body.htmlContent, /https:\/\/idilewa\.com/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
  }
});

test('welcome email sends with the variable names the Supabase integration injects', async () => {
  const envNames = [
    'SUPABASE_URL', 'SUPABASE_PUBLIC_URL', 'VITE_SUPABASE_URL',
    'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
    'NEXT_PUBLIC_SUPABASE_URL', 'APP_BASE_URL',
  ];
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const requests = [];
  // The production project carries these names and no SUPABASE_URL.
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_PUBLIC_URL;
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://integration.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_value';
  process.env.APP_BASE_URL = 'https://idilewa.com';

  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    requests.push({ url, body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
    if (url.includes('/auth/v1/admin/users/')) {
      return new Response(JSON.stringify({
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          email: 'new-user@example.com',
          created_at: new Date().toISOString(),
          user_metadata: { name: 'Ayo' },
        },
      }), { status: 200 });
    }
    if (url === 'https://api.brevo.com/v3/smtp/email') {
      return new Response(JSON.stringify({ messageId: 'test-email-id' }), { status: 201 });
    }
    throw new Error(`Unexpected request URL: ${url}`);
  };

  try {
    const response = createResponse();
    await welcomeHandler({
      method: 'POST',
      headers: {},
      body: { userId: '550e8400-e29b-41d4-a716-446655440000' },
    }, response);

    assert.equal(response.statusCode, 202);
    const lookup = requests.find(({ url }) => url.includes('/auth/v1/admin/users/'));
    assert.ok(lookup.url.startsWith('https://integration.supabase.co'), 'the injected URL must be used');
    assert.ok(requests.some(({ url }) => url.includes('api.brevo.com')), 'the welcome email must be sent');
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
  }
});
