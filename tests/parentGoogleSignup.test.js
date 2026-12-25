import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const authClientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const callbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
const apiSource = await readFile(new URL('../api/auth/welcome.js', import.meta.url), 'utf8');

test('parent sign-in and signup no longer offer Google, and children stay parent-managed', () => {
  // Google sign-in was offered in this popup and never completed, so it is gone
  // rather than left as a button that can only fail.
  assert.doesNotMatch(authDialogSource, /data-auth-google/i);
  assert.doesNotMatch(authDialogSource, /with Google/);
  assert.doesNotMatch(authDialogSource, /signInWithGoogle|beginEducatorGoogleSignup/);
  assert.match(authDialogSource, /data-auth-form="parent"/);
  assert.doesNotMatch(authDialogSource, /data-auth-form="child" data-mode="signup"/);
  assert.match(authDialogSource, /A parent or guardian must approve the account/);
});

test('parent Google callback verifies provider and confirms the parent role before routing', () => {
  assert.match(authClientSource, /'tutor-login', 'parent-signup'/);
  assert.match(authClientSource, /\/api\/auth\/welcome\?action=complete-google-signup/);
  assert.match(callbackSource, /'parent-signup'\]\.includes/);
  assert.match(callbackSource, /completeParentGoogleSignup\(\{ accessToken: callback\.session\.access_token \}\)/);
  assert.match(callbackSource, /user\?\.role !== 'parent'/);
  assert.match(callbackSource, /window\.location\.replace\(returnToHomepage \? '\/' : '\/parents\.html#\/parent-dashboard'\)/);
  assert.match(authClientSource, /returnToHomepage === true\) redirectUrl\.searchParams\.set\('returnTo', 'index'\)/);
});

test('parent Google role promotion accepts only verified Google sessions and adult profiles', () => {
  assert.match(apiSource, /admin\.auth\.getUser\(match\[1\]\)/);
  assert.match(apiSource, /providers\.includes\('google'\)/);
  assert.match(apiSource, /!user\.email_confirmed_at/);
  assert.match(apiSource, /profile\.role !== 'adult'/);
  assert.match(apiSource, /\.update\(\{ role: 'parent'/);
  assert.match(apiSource, /profile\.role === 'parent'/);
});
