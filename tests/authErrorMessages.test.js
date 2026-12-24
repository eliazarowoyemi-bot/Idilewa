import assert from 'node:assert/strict';
import test from 'node:test';
import { accountRoleMatches, normalizeAuthError } from '../src/supabaseClient.js';

test('family and tutor accounts require separate emails while adult learners use family sign-in', () => {
  assert.equal(accountRoleMatches('educator', 'educator'), true);
  assert.equal(accountRoleMatches('educator', 'parent'), false);
  assert.equal(accountRoleMatches('educator', 'adult'), false);
  assert.equal(accountRoleMatches('parent', 'adult'), true);
  assert.equal(accountRoleMatches('parent', 'educator'), false);
});

test('authentication errors explain the next step for invalid credentials and unconfirmed email', () => {
  const wrongPassword = normalizeAuthError(
    { code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 },
    'signin',
  );
  assert.match(wrongPassword, /do not match an account/i);
  assert.match(wrongPassword, /Forgot password/i);
  // The raw provider code belongs in logs, not in front of a parent.
  assert.doesNotMatch(wrongPassword, /supabase error code/i);
  assert.match(
    normalizeAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed', status: 400 }, 'signin'),
    /confirm your email/i,
  );
});

test('signup errors distinguish duplicate accounts, password policy and profile provisioning', () => {
  assert.match(
    normalizeAuthError({ code: 'user_already_exists', message: 'User already registered', status: 422 }, 'signup'),
    /sign in or use Forgot password/i,
  );
  assert.match(
    normalizeAuthError({ code: 'weak_password', message: 'Password is too weak', status: 422 }, 'signup'),
    /stronger password/i,
  );
  assert.match(
    normalizeAuthError({ message: 'Database error saving new user', status: 500 }, 'signup'),
    /profile setup failed/i,
  );
});

test('temporary service and network errors avoid raw provider messages', () => {
  assert.match(
    normalizeAuthError({ message: 'upstream timeout', status: 502 }, 'signin'),
    /temporarily unavailable/i,
  );
  assert.match(normalizeAuthError(new TypeError('Failed to fetch'), 'signin'), /check your connection/i);
  assert.match(
    normalizeAuthError({ message: 'email provider unavailable', status: 503 }, 'password-reset'),
    /could not send your password reset email/i,
  );
  assert.match(
    normalizeAuthError(new TypeError('Failed to fetch'), 'password-reset'),
    /password recovery service/i,
  );
});

test('expired recovery codes explain how to recover and retain the Supabase code', () => {
  assert.match(
    normalizeAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid', status: 403 }, 'password-recovery'),
    /recovery code is invalid or has expired/i,
  );
  assert.match(
    normalizeAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid', status: 403 }, 'password-recovery'),
    /supabase error code: otp_expired/i,
  );
});
