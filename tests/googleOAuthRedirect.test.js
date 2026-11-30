import assert from 'node:assert/strict';
import test from 'node:test';
import { validateGoogleAuthorizationUrl } from '../src/supabaseClient.js';

const serviceUrl = 'https://example.supabase.co';

test('accepts only a Google authorization URL on the configured HTTPS auth host', () => {
  const authorizationUrl = 'https://example.supabase.co/auth/v1/authorize?provider=google';
  assert.equal(validateGoogleAuthorizationUrl(authorizationUrl, serviceUrl), authorizationUrl);
});

test('rejects an authorization URL hosted outside the configured auth service', () => {
  assert.throws(
    () => validateGoogleAuthorizationUrl('https://attacker.example/auth/v1/authorize?provider=google', serviceUrl),
    /unexpected authorization link/,
  );
});

test('rejects non-Google providers and insecure non-local authorization URLs', () => {
  assert.throws(
    () => validateGoogleAuthorizationUrl('https://example.supabase.co/auth/v1/authorize?provider=github', serviceUrl),
    /unexpected authorization link/,
  );
  assert.throws(
    () => validateGoogleAuthorizationUrl('http://example.supabase.co/auth/v1/authorize?provider=google', serviceUrl),
    /unexpected authorization link/,
  );
});

test('allows HTTP only for explicitly local auth services', () => {
  const authorizationUrl = 'http://localhost:54321/auth/v1/authorize?provider=google';
  assert.equal(
    validateGoogleAuthorizationUrl(authorizationUrl, 'http://localhost:54321'),
    authorizationUrl,
  );
});
