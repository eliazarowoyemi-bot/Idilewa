import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const authDialogSource = await readFile(new URL('../src/authDialog.js', import.meta.url), 'utf8');
const authClientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');
const callbackSource = await readFile(new URL('../src/authCallback.js', import.meta.url), 'utf8');
const apiSource = await readFile(new URL('../api/auth/welcome.js', import.meta.url), 'utf8');

test('parent sign-in and signup offer Google while child profiles remain parent-managed', () => {
  assert.match(authDialogSource, /data-auth-google-action="\$\{signup \? 'signup' : 'signin'\}"/);
  assert.match(authDialogSource, /const isParentForm = state\.role === 'parent'/);
  assert.match(authDialogSource, /const parentGoogleAuth = state\.role === 'parent'/);
  assert.match(authDialogSource, /signInWithGoogle\(\{\s*redirectRoute: 'parent-signup'/);
  const childForm = authDialogSource.match(/function childForm\(\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.doesNotMatch(childForm, /data-auth-google-action/);
  assert.doesNotMatch(authDialogSource, /data-auth-form="child" data-mode="signup"/);
  assert.match(authDialogSource, /A parent or guardian must approve the account/);
});

test('parent Google callback verifies provider and confirms the parent role before routing', () => {
  assert.match(authClientSource, /'tutor-login', 'parent-signup'/);
  assert.match(authClientSource, /\/api\/auth\/welcome\?action=complete-google-signup/);
  assert.match(callbackSource, /'parent-signup'\]\.includes/);
  assert.match(callbackSource, /completeParentGoogleSignup\(\{[\s\S]*?accessToken: callback\.session\.access_token[\s\S]*?phone: pendingParent\.phone/);
  assert.match(authDialogSource, /prepareParentGoogleSignup\(\{ phone: phoneField\.value \}\)/);
  assert.match(callbackSource, /user\?\.role !== 'parent'/);
  assert.match(callbackSource, /window\.location\.replace\(returnToHomepage \? '\/' : '\/parents\.html#\/parent-dashboard'\)/);
  assert.match(authClientSource, /returnToHomepage === true\) redirectUrl\.searchParams\.set\('returnTo', 'index'\)/);
});

test('parent Google role promotion accepts only verified Google sessions and adult profiles', () => {
  assert.match(apiSource, /admin\.auth\.getUser\(match\[1\]\)/);
  assert.match(apiSource, /providers\.includes\('google'\)/);
  assert.match(apiSource, /!user\.email_confirmed_at/);
  assert.match(apiSource, /profile\.role !== 'adult'/);
  assert.match(apiSource, /\.update\(\{ role: 'parent', phone/);
  assert.match(apiSource, /readParentPhone\(req\)/);
  assert.match(apiSource, /profile\.role === 'parent'/);
});
