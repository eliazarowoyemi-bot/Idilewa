import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(path.join(root, 'styles/phase2-funnel-info.css'), 'utf8');
const js = readFileSync(path.join(root, 'src/phase2InfoAndFunnel.js'), 'utf8');

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(match, `${selector} must exist in phase2-funnel-info.css`);
  return match[1];
}

test('the plan amount never breaks inside the number', () => {
  assert.match(rule('.p2-plan-card__price strong'), /white-space:\s*nowrap/);
  assert.match(rule('.p2-plan-card__price span'), /white-space:\s*nowrap/);
});

test('the price row wraps between the amount and the period', () => {
  const price = rule('.p2-plan-card__price');
  assert.match(price, /flex-wrap:\s*wrap/);
  assert.match(price, /align-items:\s*baseline/);
});

test('the plan grid fits the width it is given instead of forcing three narrow columns', () => {
  assert.match(
    css,
    /@media \(min-width: 720px\) \{\s*\.p2-plan-grid \{\s*grid-template-columns: repeat\(auto-fit, minmax\(240px, 1fr\)\);/,
    'the plan grid must use auto-fit so narrow shells get fewer, wider cards',
  );
});

test('the markup keeps the amount and the period as separate units', () => {
  assert.ok(js.includes('class="p2-plan-card__price"'), 'the price block must keep its hook');
  assert.ok(js.includes('<strong>${escapeHtml(priceText)}</strong>'), 'the amount must be its own element');
  assert.ok(js.includes('<span>/ ${periodLabel}</span>'), 'the period must be its own element');
});
