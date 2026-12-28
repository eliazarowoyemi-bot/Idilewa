import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const navigationSource = await readFile(new URL('../src/siteNav.js', import.meta.url), 'utf8');
const navigationStyles = await readFile(new URL('../design-system.css', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

test('account navigation exposes role-specific destinations and local sign-out', () => {
  assert.match(navigationSource, /href: '\/parents\.html#\/parent-dashboard', label: 'Parent dashboard'/);
  assert.match(navigationSource, /href: '\/educator-portal\.html#\/tutor-profile', label: 'My tutor profile'/);
  assert.match(navigationSource, /href: '\/learner-portal\.html', label: 'Learning workspace'/);
  assert.match(navigationSource, /href: '\/kids\.html', label: 'Start learning'/);
  assert.match(navigationSource, /data-id-account-sign-out/);
  assert.match(navigationSource, /signOutAccount\(\)/);
  assert.match(navigationSource, /id-account__mobile-sign-out/);
});

test('drawer hides My Learning for guests and refreshes it with account state', () => {
  assert.match(navigationSource, /function renderNavigationLinks\(drawer, user = null\)/);
  assert.match(navigationSource, /user \? links : links\.filter\(\(\[href\]\) => href !== '\/learner-portal\.html'\)/);
  assert.match(navigationSource, /renderNavigationLinks\(drawer, user\)/);
});

test('account sign-out controls retain visible keyboard focus', () => {
  assert.match(navigationStyles, /\.id-account__trigger:focus-visible,[\s\S]*?\.id-account__mobile-sign-out:focus-visible/);
  assert.match(navigationStyles, /\.id-account__sign-out::after \{ display: none; \}/);
});

test('Voice Lessons landing header omits the menu button and drawer', () => {
  const headerSource = appSource.slice(appSource.indexOf('function renderHeader'), appSource.indexOf('function renderMobileNav'));
  assert.match(headerSource, /const navigationControls = page === 'voice_lessons'\s*\? ''\s*:/);
  assert.match(headerSource, /const mobileMenuMarkup = page === 'voice_lessons'\s*\? ''\s*:\s*`<dialog id="mobile-menu"/);
  assert.match(headerSource, /\$\{mobileMenuMarkup\}/);
  assert.match(headerSource, /data-action="toggle-menu" aria-label="Open navigation"/);
});
