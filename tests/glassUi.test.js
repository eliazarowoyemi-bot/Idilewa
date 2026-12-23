import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIACRITICS, insertAtCursor, keybarPlacement, matchesActionVerb, pillBox } from '../src/glassUi.js';

const root = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/glassUi.css'), 'utf8');
const js = readFileSync(path.join(root, 'src/glassUi.js'), 'utf8');
const home = readFileSync(path.join(root, 'index.html'), 'utf8');

test('every Yoruba, Igbo and Hausa mark a learner needs is on the bar', () => {
  assert.equal(DIACRITICS.length, 14);
  for (const glyph of ['ọ', 'ẹ', 'ṣ', 'à', 'á', 'è', 'é', 'ì', 'í', 'ò', 'ó', 'ù', 'ú', 'ń']) {
    assert.ok(DIACRITICS.includes(glyph), `${glyph} is missing`);
  }
});

test('a key lands at the caret and keeps the rest of the word', () => {
  assert.equal(insertAtCursor('owo', 2, 2, 'ọ'), 'owọo');
  assert.equal(insertAtCursor('', 0, 0, 'ẹ'), 'ẹ');
  assert.equal(insertAtCursor('ile', 0, 3, 'ilé'), 'ilé');
  assert.equal(insertAtCursor('abc', 99, 99, 'x'), 'abcx');
  assert.equal(insertAtCursor(null, 0, 0, 'a'), 'a');
});

test('only action buttons get the lip', () => {
  for (const label of ['Start Learning', 'Run code', 'Send', 'Complete & Next →', 'Continue Game →', 'Retry']) {
    assert.equal(matchesActionVerb(label), true, label);
  }
  for (const label of ['Meet your language tutors', 'Yorùbá', 'All tutors', '']) {
    assert.equal(matchesActionVerb(label), false, label);
  }
});

test('a pill is measured from its own group', () => {
  const button = { offsetLeft: 84, offsetWidth: 96 };
  assert.deepEqual(pillBox(button, {}), { x: 84, width: 96 });
  assert.deepEqual(pillBox(null, {}), { x: 0, width: 0 });
});

test('the pill slides with a spring and never reflows the row', () => {
  assert.match(css, /\.id-pill \{[\s\S]*transform 340ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)/);
  assert.match(js, /translate3d\(\$\{x\}px, 0, 0\)/);
  assert.match(js, /button\[aria-pressed="true"\]/);
  assert.match(js, /MutationObserver/);
});

test('the keybar is frosted glass with a specular edge', () => {
  assert.match(css, /backdrop-filter: blur\(14px\) saturate\(160%\)/);
  assert.match(css, /-webkit-backdrop-filter/);
  assert.match(css, /inset 0 1px 0 rgba\(255, 255, 255, 0\.9\)/);
  assert.match(css, /\.id-key\.is-pressed \{[\s\S]*scale\(0\.92\) translateY\(2px\)/);
  assert.match(css, /@keyframes id-shimmer/);
  assert.match(js, /id-key-preview/);
});

test('the keybar steps aside instead of covering the composer it edits', () => {
  const phone = { viewportWidth: 390, viewportHeight: 800, barHeight: 56, mobile: true };
  const composer = keybarPlacement({ ...phone, rect: { left: 16, top: 716, bottom: 760 } });
  assert.equal(typeof composer.bottom, 'number', 'a field under the dock lifts the bar');
  const barTop = 800 - composer.bottom - 56;
  assert.ok(barTop + 56 <= 716, `bar must clear the field, got top ${barTop}`);

  const highField = keybarPlacement({ ...phone, rect: { left: 16, top: 120, bottom: 164 } });
  assert.equal(highField.bottom, null, 'a field above the dock leaves the bar docked');

  const lowViewport = keybarPlacement({
    ...phone, viewportHeight: 320, rect: { left: 16, top: 240, bottom: 284 },
  });
  const lowTop = 320 - lowViewport.bottom - 56;
  assert.ok(lowTop >= 0 && lowTop + 56 <= 240, 'the lift never pushes the bar off screen');

  const desktop = keybarPlacement({
    rect: { left: 4, top: 300, bottom: 344 }, barWidth: 320, viewportWidth: 1200,
  });
  assert.equal(desktop.left, 12);
  assert.equal(desktop.top, 354);
});

test('any composer marked data-no-keybar still opts out of the diacritic bar', () => {
  assert.match(js, /closest\('\[data-no-keybar\]'\)/);
  assert.match(js, /window\.visualViewport/);
  assert.doesNotMatch(home, /id="tutorChatForm"|id="tutorModal"/, 'the simulated tutor chat is gone');
});

test('buttons carry a four pixel lip that depresses', () => {
  assert.match(css, /\[data-lip\] \{[\s\S]*box-shadow: 0 4px 0/);
  assert.match(css, /\[data-lip\]:active[\s\S]*translateY\(4px\)/);
});

test('empty answers wiggle crimson and saves pulse emerald', () => {
  assert.match(css, /@keyframes id-wiggle/);
  assert.match(css, /rgba\(190, 38, 51, 0\.22\)/);
  assert.match(css, /@keyframes id-confirm/);
  assert.match(js, /idilewa:success/);
  assert.match(js, /addEventListener\('invalid'/);
});

test('dialogs blur the page behind them and arrive on a spring', () => {
  assert.match(css, /::backdrop \{[\s\S]*backdrop-filter: blur\(10px\)/);
  assert.match(css, /@keyframes id-modal-in/);
});

test('keyboard visitors get a halo on every control', () => {
  assert.match(css, /:focus-visible \{\s*outline: 2px solid rgba\(27, 67, 50, 0\.6\)/);
});

test('the homepage loads the glass layer and it steps aside for reduced motion', () => {
  assert.match(home, /glassUi\.css/);
  assert.match(home, /glassUi\.js/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
