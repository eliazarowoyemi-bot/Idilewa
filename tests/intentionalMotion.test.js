import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { confettiPieces, parallaxOffset, pathProgress, staggerDelay } from '../src/intentionalMotion.js';

const root = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/intentionalMotion.css'), 'utf8');
const js = readFileSync(path.join(root, 'src/intentionalMotion.js'), 'utf8');
const home = readFileSync(path.join(root, 'index.html'), 'utf8');

test('cards stagger in at a human interval', () => {
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(1), 55);
  assert.equal(staggerDelay(4), 220);
  assert.ok(staggerDelay(30) <= 12 * 55, 'a long grid never waits longer than twelve steps');
});

test('pathway progress is clamped to the walk', () => {
  assert.equal(pathProgress(-100, 0, 1000), 0);
  assert.equal(pathProgress(0, 0, 1000), 0);
  assert.equal(pathProgress(250, 0, 1000), 0.25);
  assert.equal(pathProgress(1000, 0, 1000), 1);
  assert.equal(pathProgress(5000, 0, 1000), 1);
  assert.equal(pathProgress(500, 0, 0), 0);
});

test('parallax stays inside its bounds so it cannot reach the copy', () => {
  assert.ok(Math.abs(parallaxOffset(0, 0)) === 0);
  assert.ok(Math.abs(parallaxOffset(5000, 0)) <= 16);
  assert.ok(Math.abs(parallaxOffset(0, 5000)) <= 16);
  assert.ok(parallaxOffset(600, 500) < 0, 'a layer below the fold drifts up');
});

test('a burst is a ring of pieces with colour and delay', () => {
  const pieces = confettiPieces(12, () => 0.5);
  assert.equal(pieces.length, 12);
  for (const piece of pieces) {
    assert.ok(Number.isFinite(piece.x) && Number.isFinite(piece.y));
    assert.match(piece.hue, /^#[0-9a-f]{6}$/i);
    assert.ok(piece.delay >= 0 && piece.delay <= 60);
  }
});

test('the pathway draws a curved connector and a tick on completion', () => {
  assert.match(js, /id-path__fill/);
  assert.match(js, /pathLength/);
  assert.match(js, /C \$\{previous\.x\}/);
  assert.match(css, /#main \.step \.id-check[\s\S]*stroke-dashoffset: 1/);
  assert.match(css, /@keyframes id-check-draw/);
});

test('motion never leaves a section hidden', () => {
  assert.match(js, /const rescue = /);
  assert.match(js, /setTimeout\(\(\) => rescue\(true\), 4000\)/);
});

test('the rail snaps and game canvases contain their scroll', () => {
  assert.match(css, /\.testTrack \{\s*scroll-snap-type: x mandatory/);
  assert.match(css, /\.testSlide \{\s*scroll-snap-align: center/);
  assert.match(css, /overscroll-behavior: contain/);
  assert.match(css, /touch-action: manipulation/);
});

test('every ambient loop has a keyframe and a reduced-motion escape', () => {
  for (const name of ['id-orbit', 'id-bubble', 'id-wave', 'id-sway']) {
    assert.ok(css.includes(`@keyframes ${name}`), `${name} keyframes`);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\[data-ambient\],[\s\S]*animation: none/);
});

test('the homepage loads the motion layer and the module bails on reduced motion', () => {
  assert.match(home, /intentionalMotion\.css/);
  assert.match(home, /intentionalMotion\.js/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /if \(typeof document === 'undefined' \|\| prefersReducedMotion\(win\)\) return;/);
});
