import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(path.join(root, 'styles/subscription-pages.css'), 'utf8');
const menuRule = css.match(/\.site-header \.pricing-menu \{([\s\S]*?)\}/)[1];
const rowRule = css.match(/\.pricing-menu-group > a,\n\.pricing-menu-actions > a:not\(\.btn\) \{([\s\S]*?)\}/)[1];

test('the pricing menu sizes itself against the header instead of the burger column', () => {
  assert.match(menuRule, /grid-area: auto/);
  assert.match(menuRule, /max-width: 390px/);
  assert.match(menuRule, /left: 0/);
  assert.match(menuRule, /right: 0/);
});

test('header link trimming never reaches the pricing menu', () => {
  const navSelectors = css
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('.site-header nav'));

  assert.ok(navSelectors.length > 0);
  for (const selector of navSelectors) {
    assert.match(selector, /:not\(\.pricing-menu\)/, selector);
  }
});

test('pricing menu rows keep a finger sized target and readable copy', () => {
  assert.match(rowRule, /min-height: 44px/);
  assert.match(rowRule, /line-height: 1\.3/);
  assert.match(menuRule, /font-size: 15px/);
});
