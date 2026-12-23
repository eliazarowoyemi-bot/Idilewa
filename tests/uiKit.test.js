import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PROVERBS, fold, matchesQuery, monogramFrom, proverbAt } from '../src/uiKit.js';

const root = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/uiKit.css'), 'utf8');
const js = readFileSync(path.join(root, 'src/uiKit.js'), 'utf8');
const home = readFileSync(path.join(root, 'index.html'), 'utf8');

test('search folds underdots and tone marks away', () => {
  assert.equal(fold('Yorùbá'), 'yoruba');
  assert.equal(fold('Ọ̀yẹ́'), 'oye');
  assert.equal(fold('Ìdíléwa'), 'idilewa');
  assert.equal(fold('Àwọn ọ̀rọ̀ eré'), 'awon oro ere');
  assert.equal(fold('Tọ́yìn'), 'toyin');
});

test('a bare query finds the marked word and vice versa', () => {
  assert.equal(matchesQuery('Yorùbá · Igbo', 'yoruba'), true);
  assert.equal(matchesQuery('Yorùbá · Igbo', 'YORUBA'), true);
  assert.equal(matchesQuery('Ọ̀yẹ́', 'oye'), true);
  assert.equal(matchesQuery('Ọ̀yẹ́', 'owo'), false);
  assert.equal(matchesQuery('anything', ''), true);
});

test('monograms stand in when a portrait fails', () => {
  assert.equal(monogramFrom('Adé'), 'AD');
  assert.equal(monogramFrom('Nneka Obi'), 'NO');
  assert.equal(monogramFrom(''), 'Ì');
});

test('the proverb rotation is stable and wraps both ways', () => {
  assert.equal(PROVERBS.length, 4);
  assert.equal(proverbAt(0).language, 'Yorùbá');
  assert.equal(proverbAt(4).language, 'Yorùbá');
  assert.equal(proverbAt(-1).language, 'Kiswahili');
  for (const proverb of PROVERBS) {
    assert.ok(proverb.text.length > 10 && proverb.meaning.length > 10, proverb.language);
  }
});

test('every proverb keeps its own language marks', () => {
  assert.match(PROVERBS[0].text, /ọ|ẹ|ṣ|̀/);
  assert.match(PROVERBS[1].text, /ụ|ọ|̀|́/);
  assert.match(PROVERBS[3].text, /[a-z]/);
});

test('toasts are polite, capped and dismissable', () => {
  assert.match(js, /aria-live', 'polite'/);
  assert.match(js, /parent\.children\.length > 3/);
  assert.match(js, /is-leaving/);
  assert.match(css, /\.id-toast-host \{[\s\S]*position: fixed/);
});

test('tooltips are clamped inside the viewport', () => {
  assert.match(js, /window\.innerWidth - tipRect\.width - margin/);
  assert.match(css, /max-width: min\(280px, calc\(100vw - 24px\)\)/);
});

test('counters use tabular figures so they never jitter', () => {
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(js, /export function countTo/);
});

test('the audio lock cancels the previous clip before speaking', () => {
  assert.match(js, /speechSynthesis\?\.cancel\(\)/);
  assert.match(js, /is-speaking/);
});

test('glass surfaces keep a specular edge and a reduced-motion escape', () => {
  assert.match(css, /backdrop-filter: blur\(12px\) saturate\(150%\)/);
  assert.match(css, /inset 0 1px 0 rgba\(255, 255, 255, 0\.9\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('the homepage loads the kit', () => {
  assert.match(home, /uiKit\.css/);
  assert.match(home, /uiKit\.js/);
});
