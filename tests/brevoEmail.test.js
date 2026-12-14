import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { BrevoEmailError, sendBrevoEmail } from '../src/server/brevoEmail.js';

test('Brevo client sends the supported API payload without exposing its key in the body', async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (input, init = {}) => {
    request = {
      url: String(input),
      headers: init.headers,
      body: JSON.parse(init.body),
    };
    return new Response(JSON.stringify({ messageId: 'test-email-id' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await sendBrevoEmail({
      to: 'parent@example.com',
      subject: 'Test subject',
      html: '<p>Hello</p>',
      text: 'Hello',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(request.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request.headers.get('api-key'), 'test-brevo-api-key');
  assert.deepEqual(request.body.sender, { email: 'no-reply@example.com', name: 'Idilewa Test' });
  assert.deepEqual(request.body.to, [{ email: 'parent@example.com' }]);
  assert.equal(request.body.subject, 'Test subject');
  assert.equal(request.body.htmlContent, '<p>Hello</p>');
  assert.equal(request.body.textContent, 'Hello');
  assert.equal(JSON.stringify(request.body).includes('test-brevo-api-key'), false);
});

test('Brevo client reports provider rejections without exposing response content', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: 'unauthorized',
    message: 'provider detail',
  }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });

  try {
    await assert.rejects(
      sendBrevoEmail({
        to: 'parent@example.com',
        subject: 'Test subject',
        html: '<p>Hello</p>',
        text: 'Hello',
      }),
      (error) => error instanceof BrevoEmailError
        && error.statusCode === 401
        && !error.message.includes('provider detail'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Brevo sends a single confirmation to deduplicated parent and learner recipients', async () => {
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (_input, init = {}) => {
    requestBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ messageId: 'test-email-id' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await sendBrevoEmail({
      to: ['parent@example.com', 'learner@example.com', 'PARENT@example.com'],
      subject: 'Session details',
      html: '<p>Join</p>',
      text: 'Join',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(requestBody.to, [
    { email: 'parent@example.com' },
    { email: 'learner@example.com' },
  ]);
});

test('Brevo prints the exact response body when it rejects a message', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const logged = [];
  globalThis.fetch = async () => new Response(JSON.stringify({
    code: 'unauthorized',
    message: 'Key not found',
  }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  console.error = (...parts) => logged.push(parts.join(' '));

  try {
    await assert.rejects(sendBrevoEmail({
      to: 'parent@example.com',
      subject: 'Test subject',
      html: '<p>Hello</p>',
      text: 'Hello',
    }));
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }

  const line = logged.join('\n');
  assert.match(line, /returned 401/);
  assert.match(line, /"code":"unauthorized"/);
  assert.match(line, /Key not found/);
});

test('Brevo configuration fails at startup when the API key is empty', () => {
  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    "await import('./src/server/brevoEmail.js')",
  ], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      DOTENV_CONFIG_PATH: path.resolve('tests', '.env-not-loaded'),
      IDILEWA_BREVO: '',
      BREVO_API_KEY: 'old-key-name-must-not-be-read',
      BREVO_FROM_EMAIL: 'no-reply@example.com',
    },
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /IDILEWA_BREVO is required/);
});
