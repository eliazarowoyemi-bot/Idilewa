import assert from 'node:assert/strict';
import test from 'node:test';
import { requestPasswordReset } from '../src/supabaseClient.js';

test('password recovery requests the existing server-side Brevo code flow', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    requests.push({ url: String(input), init });
    return new Response(JSON.stringify({
      message: 'If the account exists and needs a code, an email will be sent.',
    }), { status: 202, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    await requestPasswordReset('Parent@Example.com');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/api/auth/welcome?action=email-code');
    assert.equal(requests[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(requests[0].init.body), {
      email: 'parent@example.com',
      purpose: 'recovery',
    });
    assert.ok(requests[0].init.signal instanceof AbortSignal);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('password recovery validates email before contacting the service', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return new Response('{}', { status: 202 });
  };

  try {
    await assert.rejects(requestPasswordReset('not-an-email'), /valid account email/i);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
