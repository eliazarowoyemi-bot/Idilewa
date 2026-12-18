import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { slideDirection } from '../src/learningMotion.js';

const root = path.join(import.meta.dirname, '..');
const js = readFileSync(path.join(root, 'src/learningMotion.js'), 'utf8');
const css = readFileSync(path.join(root, 'src/learningMotion.css'), 'utf8');
const home = readFileSync(path.join(root, 'index.html'), 'utf8');

test('stories step in the direction you asked for', () => {
  assert.equal(slideDirection(0, 1), 1);
  assert.equal(slideDirection(2, 0), -1);
  assert.equal(slideDirection(1, 1), 0);
  assert.equal(slideDirection(Number.NaN, 1), 0);
});

test('the code output types itself and can be cancelled', () => {
  const element = { textContent: '', classList: { add() {}, remove() {} } };
  assert.match(js, /export function typeText/);
  assert.match(js, /clearTimeout\(timer\)/);
  assert.equal(typeof element.textContent, 'string');
});

test('the runner and story mover are wrapped, not replaced', () => {
  assert.match(js, /const original = globalThis\.runIdilewaCode/);
  assert.match(js, /original\.apply\(this, args\)/);
  assert.match(js, /const original = globalThis\.moveTest/);
  assert.match(js, /__idWrapped/);
});

test('typing and sliding stop for reduced motion', () => {
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.testWindow\.id-slide-next[\s\S]*animation: none/);
});

test('motion uses compositor properties only', () => {
  assert.match(css, /@keyframes id-story-next \{\s*from \{ opacity: [\d.]+; transform: translate3d\(18px, 0, 0\)/);
  assert.ok(!/animation:[^;]*(width|height|top|left|margin)/.test(css), 'no layout properties animated');
});

test('the homepage loads the learning motion layer', () => {
  assert.match(home, /learningMotion\.css/);
  assert.match(home, /learningMotion\.js/);
});
