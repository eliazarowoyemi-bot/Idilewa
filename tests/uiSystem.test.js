import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const systemCss = await readFile(new URL('../design-system.css', import.meta.url), 'utf8');
const learnerLogin = await readFile(new URL('../learner-login.html', import.meta.url), 'utf8');
const guardian = await readFile(new URL('../guardian-connection.html', import.meta.url), 'utf8');
const pricing = await readFile(new URL('../pricing.html', import.meta.url), 'utf8');
const motionSource = await readFile(new URL('../src/motion.js', import.meta.url), 'utf8');
const uiSource = await readFile(new URL('../src/uiSystem.js', import.meta.url), 'utf8');

test('the design system carries the full token scales, not ad hoc values', () => {
  for (const token of [
    '--id-s-1', '--id-s-16',
    '--id-fs-2xs', '--id-fs-4xl',
    '--id-r-sm', '--id-r-pill',
    '--id-e-1', '--id-e-3',
    '--id-dur-1', '--id-dur-4',
    '--id-ease-out', '--id-ring',
    '--id-forest-900', '--id-danger-soft',
  ]) {
    assert.match(systemCss, new RegExp(`${token}:`), `${token} must exist`);
  }
});

test('the primitives exist as one namespaced set', () => {
  for (const selector of [
    '.id-btn', '.id-btn--primary', '.id-btn--secondary', '.id-btn--ghost', '.id-btn--danger',
    '.id-field', '.id-field.is-invalid', '.id-alert', '.id-badge',
    '.id-card', '.id-skeleton', '.id-empty', '.id-toast',
  ]) {
    assert.ok(systemCss.includes(selector), `${selector} must be defined`);
  }
});

test('no system keyframe animates a layout or paint property', () => {
  const blocks = [];
  const opener = /@keyframes[^{]+\{/g;
  let match;
  while ((match = opener.exec(systemCss))) {
    let depth = 1;
    let i = opener.lastIndex;
    while (i < systemCss.length && depth > 0) {
      if (systemCss[i] === '{') depth += 1;
      else if (systemCss[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push(systemCss.slice(match.index, i));
  }
  assert.ok(blocks.length >= 4, 'the system defines its own keyframes');
  for (const block of blocks) {
    const name = block.slice(0, 40).split('{')[0];
    for (const property of ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'box-shadow', 'filter']) {
      assert.doesNotMatch(
        block,
        new RegExp(`(^|[{;\\s])${property}\\s*:`, 'm'),
        `${name} must not animate ${property} (paint/layout bound)`,
      );
    }
  }
});

test('the motion layer only writes transform and opacity', () => {
  for (const forbidden of ['style.width', 'style.height', 'style.top', 'style.left', 'style.boxShadow', 'style.filter']) {
    assert.ok(!motionSource.includes(forbidden), `motion.js must not write ${forbidden}`);
  }
  assert.match(motionSource, /el\.style\.transform/);
  assert.match(motionSource, /el\.style\.opacity/);
  assert.match(motionSource, /prefers-reduced-motion: reduce/);
});

test('reduced motion is honoured by every entry point', () => {
  assert.match(motionSource, /export function press/);
  assert.match(motionSource, /export function stagger/);
  assert.match(motionSource, /export function countUp/);
  assert.match(motionSource, /export function tilt/);
  assert.match(systemCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*data-stagger/);
});

test('the UI helpers cover loading, field errors and toasts', () => {
  assert.match(uiSource, /export function toast/);
  assert.match(uiSource, /export function setFieldError/);
  assert.match(uiSource, /export function clearFieldError/);
  assert.match(uiSource, /export function setButtonLoading/);
  assert.match(uiSource, /aria-busy/);
});

test('the learner sign-in hand-off uses the system card with no inline styles', () => {
  assert.match(learnerLogin, /href="\/design-system\.css"/);
  assert.match(learnerLogin, /class="id-card id-card--lg"/);
  assert.match(learnerLogin, /class="id-btn id-btn--primary id-btn--block"/);
  assert.doesNotMatch(learnerLogin, /<style[\s>]/);
  assert.doesNotMatch(learnerLogin, /style="/);
});

test('guardian approval is rebuilt on the system with real states', () => {
  assert.match(guardian, /href="\/design-system\.css"/);
  assert.match(guardian, /class="id-card id-card--lg"/);
  assert.match(guardian, /id="skeleton"[\s\S]*id-skeleton/);
  assert.match(guardian, /id-alert--danger/);
  assert.match(guardian, /data-press/);
  assert.doesNotMatch(guardian, /<style[\s>]/);
  assert.doesNotMatch(guardian, /style="/);
});

test('pricing adopts tokens, motion and iconography instead of emoji', () => {
  assert.match(pricing, /src="\/src\/uiSystem\.js"/);
  assert.match(pricing, /<section class="pv-plans" id="plans"/);
  assert.match(pricing, /data-press/);
  assert.doesNotMatch(pricing, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'no emoji left on pricing');
  assert.match(pricing, /class="pv-plan-mark"[\s\S]{0,200}<svg/, 'each plan carries a stroked icon');
});

test('the business selectors pricing depends on are untouched', () => {
  for (const hook of [
    'id="pvMonthly"',
    'id="pvYearly"',
    'id="pvCurrency"',
    'data-price="premium"',
    'data-plan-link="premium"',
    'href="/payment.html?plan=premium',
    'href="/kids-signup.html?plan=free',
  ]) {
    assert.ok(pricing.includes(hook), `${hook} must survive the visual pass`);
  }
});
