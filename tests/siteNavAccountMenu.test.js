import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const navigationSource = await readFile(new URL('../src/siteNav.js', import.meta.url), 'utf8');
const navigationStyles = await readFile(new URL('../design-system.css', import.meta.url), 'utf8');

test('account navigation exposes role-specific destinations and local sign-out', () => {
  assert.match(navigationSource, /href: '\/parents\.html#\/parent-dashboard', label: 'Parent dashboard'/);
  assert.match(navigationSource, /href: '\/educator-portal\.html#\/tutor-profile', label: 'My tutor profile'/);
  assert.match(navigationSource, /href: '\/profile\.html', label: 'Child profile'/);
  assert.match(navigationSource, /href: '\/kids\.html', label: 'Start learning'/);
  assert.match(navigationSource, /data-id-account-sign-out/);
  assert.match(navigationSource, /signOutAccount\(\)/);
  assert.match(navigationSource, /id-account__mobile-sign-out/);
});

test('drawer hides My Progress for guests and refreshes it with account state', () => {
  assert.match(navigationSource, /function renderNavigationLinks\(drawer, user = null\)/);
  assert.match(navigationSource, /user \? links : links\.filter\(\(\[href\]\) => href !== '\/profile\.html'\)/);
  assert.match(navigationSource, /renderNavigationLinks\(drawer, user\)/);
});

test('account navigation verifies the live Supabase session on each page load', () => {
  assert.match(navigationSource, /import \{ restoreAuthSession, signOut as signOutAccount \} from '\.\/supabaseClient\.js'/);
  assert.match(navigationSource, /void restoreAuthSession\(\)\.catch\(/);
  assert.match(navigationSource, /window\.addEventListener\(AUTH_STATE_CHANGED_EVENT, render\)/);
});

test('account sign-out controls retain visible keyboard focus', () => {
  assert.match(navigationStyles, /\.id-account__trigger:focus-visible,[\s\S]*?\.id-account__mobile-sign-out:focus-visible/);
  assert.match(navigationStyles, /\.id-account__sign-out::after \{ display: none; \}/);
});
