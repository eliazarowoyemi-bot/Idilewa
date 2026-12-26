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

test('the homepage wordmark rolls like a slot machine and respects reduced motion', () => {
  assert.equal((indexSource.match(/class="id-splash__slot"/g) || []).length, 7);
  assert.equal((indexSource.match(/id-splash__slot-track" aria-hidden="true"/g) || []).length, 7);
  assert.match(indexSource, /@keyframes idSplashSlotRoll/);
  assert.match(indexSource, /aria-label="Ìdíléwa"/);
  assert.doesNotMatch(indexSource, /idSplashWordBounce/);
  assert.match(indexSource, /@media \(prefers-reduced-motion: reduce\)[^\n]*id-splash__slot-track[^\n]*transform: translateY\(0\)/);
  assert.match(indexSource, /\.id-splash__mark \{ opacity: 1 !important; \}/);
  assert.match(indexSource, /\.id-splash__ring \{ stroke-dashoffset: 0 !important; \}/);
  assert.match(indexSource, /\.id-splash__leaf \{ opacity: 1 !important; \}/);
  assert.match(splashSource, /const SLOT_WORD = \[/);
  assert.match(splashSource, /class="id-splash__slot"/);
  assert.match(splashSource, /id-splash__slot-track/);
});

test('the shared public footer does not mount inside the tutor workspace', () => {
  assert.match(footerSource, /portalPath\.endsWith\('\/educator-portal'\) \|\| portalPath\.endsWith\('\/educator-portal\.html'\)\) return;/);
});
