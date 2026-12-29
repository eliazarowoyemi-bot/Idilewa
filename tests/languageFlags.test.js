import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createLanguageEmblemSvg } from '../src/mascotCompanion.js';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

test('Yorùbá, Igbo and Hausa use the Nigerian flag while Kiswahili keeps its own flag', () => {
  const yoruba = createLanguageEmblemSvg('yo');
  const igbo = createLanguageEmblemSvg('ig');
  const hausa = createLanguageEmblemSvg('ha');
  const swahili = createLanguageEmblemSvg('sw');

  assert.equal(yoruba, igbo);
  assert.equal(yoruba, hausa);
  assert.match(yoruba, /var\(--p1-flag-yo-a\)/);
  assert.match(yoruba, /x="12" y="0" width="12" height="24"/);
  assert.doesNotMatch(yoruba, /p1-flag-ig|p1-flag-ha|p1-accent-warm/);
  assert.notEqual(swahili, yoruba);
  assert.match(swahili, /p1-flag-sw-a/);

  assert.match(appSource, /\{ id: "yoruba", name: "Yorùbá", flag: "🇳🇬"/);
  assert.match(appSource, /\{ id: "igbo", name: "Igbo", flag: "🇳🇬"/);
  assert.match(appSource, /\{ id: "hausa", name: "Hausa", flag: "🇳🇬"/);
  assert.doesNotMatch(appSource, /🇧🇯|🇳🇪/);
  assert.match(appSource, /\{ id: "swahili", name: "Kiswahili", flag: "🇰🇪 🇹🇿"/);
});
