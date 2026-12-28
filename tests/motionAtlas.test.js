import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MOTION_DURATIONS,
  MOTION_PRINCIPLES,
  PAGE_PROFILES,
  bootstrapMotion,
  celebrate,
  motionPageName,
} from '../src/motion.js';

const root = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/motion.css'), 'utf8');
const controller = readFileSync(path.join(root, 'src/motion.js'), 'utf8');
const motionLayer = readFileSync(path.join(root, 'src/ui-motion.css'), 'utf8');

test('the atlas names all twenty principles', () => {
  assert.equal(MOTION_PRINCIPLES.length, 20);
  for (const name of ['squash-and-stretch', 'von-restorff', 'fitts-law', 'hicks-law', 'peak-end', 'pose-to-pose']) {
    assert.ok(MOTION_PRINCIPLES.includes(name), name);
  }
  assert.equal(MOTION_DURATIONS.tap, 120);
  assert.equal(MOTION_DURATIONS.view, 380);
  for (const page of ['home', 'academy', 'pricing', 'tutors', 'heritage', 'dashboard']) {
    assert.ok(Array.isArray(PAGE_PROFILES[page]), page);
  }
});

test('the page profile is derived without touching page markup', () => {
  assert.equal(motionPageName({ pathname: '/' }), 'home');
  assert.equal(motionPageName({ pathname: '/index.html' }), 'home');
  assert.equal(motionPageName({ pathname: '/pricing.html' }), 'pricing');
  assert.equal(motionPageName({ pathname: '/parents.html' }), 'dashboard');
  assert.equal(motionPageName({ pathname: '/voice_lessons.html' }), 'academy');
});

test('the shared layer is imported after the polish layer on every page', () => {
  assert.match(motionLayer, /^@import url\('\.\/motion\.css'\);/);
  const pages = readdirSync(root).filter((file) => file.endsWith('.html'));
  assert.ok(pages.length >= 54);
  for (const page of pages) {
    const html = readFileSync(path.join(root, page), 'utf8');
    assert.ok(html.includes('src="/src/motion.js"'), `${page} does not load the controller`);
  }
});

test('the atlas contains the scroll, layout and modal patterns', () => {
  for (const pattern of [
    /\.id-motion-progress/,
    /animation-timeline: scroll\(root block\)/,
    /data-motion-atlas/,
    /data-motion-split/,
    /data-motion-scrolly/,
    /data-motion-track/,
    /id-motion-dialog-in/,
    /scroll-snap-type: x mandatory/,
    /scroll-snap-type: y proximity/,
    /backdrop-filter: blur\(12px\)/,
    /id-motion-accordion-in/,
    /id-motion-burst/,
  ]) {
    assert.match(css, pattern);
  }
});

test('every keyframe stays on the GPU contract', () => {
  const blocks = [];
  const opener = /@keyframes[^{]+\{/g;
  let match;
  while ((match = opener.exec(css))) {
    let depth = 1;
    let index = opener.lastIndex;
    while (index < css.length && depth > 0) {
      if (css[index] === '{') depth += 1;
      else if (css[index] === '}') depth -= 1;
      index += 1;
    }
    blocks.push(css.slice(match.index, index));
  }
  assert.ok(blocks.length >= 6);
  for (const block of blocks) {
    const name = block.slice(0, 40).split('{')[0];
    for (const property of ['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'box-shadow', 'filter']) {
      assert.doesNotMatch(block, new RegExp(`(^|[{;\\s])${property}\\s*:`, 'm'), `${name} animates ${property}`);
    }
  }
});

test('reduced motion is a real opt-out, not a hidden page', () => {
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\[data-motion-atlas\][\s\S]*opacity: 1;[\s\S]*transform: none;/);
  assert.match(controller, /prefers-reduced-motion: reduce/);
  assert.match(controller, /if \(booted \|\| !doc\?\.documentElement \|\| prefersReducedMotion\(win\)\) return false;/);
  assert.equal(celebrate({ ownerDocument: null }), null);
  assert.equal(bootstrapMotion(null, {}), false);
});

test('the controller never writes layout or paint properties', () => {
  for (const forbidden of ['style.width', 'style.height', 'style.top', 'style.left', 'style.boxShadow', 'style.filter']) {
    assert.ok(!controller.includes(forbidden), `motion.js must not write ${forbidden}`);
  }
  assert.match(controller, /style\.setProperty\('--motion-scroll'/);
  assert.match(controller, /classList\.add\('id-motion'\)/);
  assert.match(controller, /bindRevealAtlas/);
  assert.match(controller, /bindModalOrigin/);
  assert.match(controller, /bindTrackAtlas/);
});

test('the atlas only adds motion when the visitor accepts it', () => {
  assert.match(controller, /doc\.documentElement\.classList\.add\('id-motion'\)/);
  assert.match(controller, /classList\.remove\('id-motion'\)/);
  assert.match(controller, /is-motion-in/);
});

test('no page uses a stale scroll progress or a fake width animation', () => {
  assert.doesNotMatch(css, /transition:[^;]*\bwidth\b/);
  assert.doesNotMatch(css, /transition:[^;]*\bheight\b/);
  assert.doesNotMatch(css, /transition:[^;]*\bmargin\b/);
  assert.doesNotMatch(css, /transition:[^;]*\btop\b/);
});
