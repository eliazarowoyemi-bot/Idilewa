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

test('a recovery link is recognised in both the query string and the hash', async () => {
  const { readAuthCallbackParams } = await import('../src/supabaseClient.js');

  const fromQuery = readAuthCallbackParams(
    'https://idilewa.com/auth-callback.html?type=recovery&token_hash=pkce-hash-value',
  );
  assert.equal(fromQuery.type, 'recovery');
  assert.equal(fromQuery.tokenHash, 'pkce-hash-value');
  assert.equal(fromQuery.code, '');

  const fromHash = readAuthCallbackParams(
    'https://idilewa.com/auth-callback.html#access_token=abc&refresh_token=def&type=recovery',
  );
  assert.equal(fromHash.type, 'recovery');
  assert.equal(fromHash.tokenHash, '');

  const pkceCode = readAuthCallbackParams(
    'https://idilewa.com/auth-callback.html?code=7d1f-code&type=recovery',
  );
  assert.equal(pkceCode.code, '7d1f-code');

  const expired = readAuthCallbackParams(
    'https://idilewa.com/auth-callback.html#error=access_denied&error_description=Email+link+is+invalid+or+has+expired',
  );
  assert.match(expired.error, /invalid or has expired/i);
});
