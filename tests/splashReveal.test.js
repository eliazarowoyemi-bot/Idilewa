import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const splashSource = await readFile(new URL('../src/splashReveal.js', import.meta.url), 'utf8');
const footerSource = await readFile(new URL('../src/siteFooter.js', import.meta.url), 'utf8');

test('homepage brand splash is rendered before the homepage and is a short welcome', () => {
  assert.match(splashSource, /const SPLASH_DURATION_MS = 2200;/);
  assert.doesNotMatch(splashSource, /sessionStorage/);
  assert.match(indexSource, /<body><div class="id-splash" id="idSplash"/);
  assert.ok(indexSource.indexOf('id="idSplash"') < indexSource.indexOf('<header class="premium-header'));
  assert.match(indexSource, /html\.id-splash-lock body > :not\(\.id-splash\) \{ visibility: hidden !important; \}/);
  assert.match(indexSource, /src="\.\/src\/splashReveal\.js"/);
});

test('the shared public footer does not mount inside the tutor workspace', () => {
  assert.match(footerSource, /portalPath\.endsWith\('\/educator-portal'\) \|\| portalPath\.endsWith\('\/educator-portal\.html'\)\) return;/);
});

test('tutor account pages and a signed-in parent portal never mount the public footer', () => {
  for (const page of ['/tutor-login', '/tutor-signup', '/tutor-workspace', '/auth-callback']) {
    assert.ok(footerSource.includes(`'${page}'`), `${page} must be treated as an account-only page`);
  }
  assert.match(footerSource, /isSignedInParentPortal\(portalPath\)/);
  assert.match(footerSource, /user\?\.role === 'parent'/);
});
