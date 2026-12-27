import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSpokenText, spokenMatchesTarget } from '../src/pronunciationCheck.js';

test('spoken text ignores case, punctuation, tone marks and underdots', () => {
  assert.equal(normalizeSpokenText('Ọ̀kan!'), 'okan');
  assert.equal(normalizeSpokenText('Ẹ káàárọ̀'), 'e kaaaro');
  assert.equal(normalizeSpokenText('Ɗaya'), 'daya');
  assert.equal(normalizeSpokenText('  Báwo   ni? '), 'bawo ni');
});

test('the expected word passes when the child says it', () => {
  assert.equal(spokenMatchesTarget('Omi', 'Omi'), true);
  assert.equal(spokenMatchesTarget('omi', 'Omi'), true);
  assert.equal(spokenMatchesTarget('Ọ̀kan', 'Okan'), true);
  assert.equal(spokenMatchesTarget('Ẹ káàárọ̀', 'Ẹ káàárọ̀'), true);
  assert.equal(spokenMatchesTarget('bawo ni', 'Báwo ni?'), true);
});

test('a wrong word never passes', () => {
  assert.equal(spokenMatchesTarget('rubbish', 'Omi'), false);
  assert.equal(spokenMatchesTarget('water', 'Omi'), false);
  assert.equal(spokenMatchesTarget('banana', 'Omi'), false);
  assert.equal(spokenMatchesTarget('bawo', 'Báwo ni?'), false);
  assert.equal(spokenMatchesTarget('how are you', 'Báwo ni?'), false);
});

test('an empty transcript never passes', () => {
  assert.equal(spokenMatchesTarget('', 'Omi'), false);
  assert.equal(spokenMatchesTarget('   ', 'Omi'), false);
  assert.equal(spokenMatchesTarget('Omi', ''), false);
});

test('a short extra word is allowed but a long different sentence is not', () => {
  assert.equal(spokenMatchesTarget('omi water', 'Omi'), true);
  assert.equal(spokenMatchesTarget('omi ni water', 'Omi'), true);
  assert.equal(spokenMatchesTarget('omi ni water one two three', 'Omi'), false);
});
