import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  filterHeritageRecords,
  getHeritageCollectionCounts,
} from '../src/heritageLibrary.js';

const heritageSource = await readFile(new URL('../src/heritageLibrary.js', import.meta.url), 'utf8');
const heritageCssSource = await readFile(new URL('../src/heritageLibrary.css', import.meta.url), 'utf8');

const records = [
  { id: 'YO-01', title: 'Ìjàpá àti Àwọn Ẹyẹ', category: 'Folktales', language: 'Yorùbá', story: 'A tortoise learns gratitude.' },
  { id: 'ED17-1', title: 'The Weaver and the Rain Cloud', category: 'Folktales', language: 'Yorùbá', age: '6–8', body: 'A young weaver asks for help.' },
  { id: 'IG-01', title: 'Mbe na Enyi', category: 'History', language: 'Igbo', story: 'A community remembers its past.' },
];

test('heritage welcome stage no longer shows the requested editorial notice', () => {
  assert.doesNotMatch(
    heritageSource,
    /Ìdíléwa · Original educational fiction · Unverified translations are clearly labelled · This sample is not a rights-cleared production library\./,
  );
  assert.doesNotMatch(
    heritageSource,
    /This is original educational fiction, not a reproduced traditional folktale\. Stories for ages 9–16\+ are shorter than planned publication manuscripts; Yorùbá drafts remain pending independent linguistic review\./,
  );
  assert.match(heritageSource, /Explore an original story about integrity and kindness/);
  assert.doesNotMatch(
    heritageSource,
    /Reading rankings are coming soon\. No estimated or demonstration read counts are shown\./,
  );
});

test('heritage filters combine search, category, language, and assigned age without mutating records', () => {
  const result = filterHeritageRecords(records, {
    query: 'WEAVER',
    category: 'Folktales',
    language: 'Yorùbá',
    age: '6–8',
  });

  assert.deepEqual(result.map((record) => record.id), ['ED17-1']);
  assert.equal(records.length, 3);
});

test('heritage age filtering excludes catalogue entries without editorial age assignment', () => {
  const result = filterHeritageRecords(records, { age: '6–8' });

  assert.deepEqual(result.map((record) => record.id), ['ED17-1']);
});

test('heritage age cards use landscape media at every responsive size', () => {
  assert.match(heritageCssSource, /\.heritage-age-card img\s*\{[\s\S]*?aspect-ratio:\s*2\s*\/\s*1;/);
  assert.match(heritageCssSource, /\.heritage-age-card img\s*\{[\s\S]*?block-size:\s*auto;/);
  assert.match(heritageCssSource, /\.heritage-age-card img\s*\{[\s\S]*?object-fit:\s*cover;/);
  assert.match(heritageCssSource, /@media \(max-width: 640px\)[\s\S]*?\.heritage-age-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,/);
  assert.match(heritageCssSource, /@media \(max-width: 430px\)[\s\S]*?\.heritage-age-grid\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(heritageCssSource, /\.heritage-age-card img\s*\{[\s\S]*?aspect-ratio:\s*1\.48/);
});

test('heritage catalogue images fill their card frames without empty bands', () => {
  for (const selector of ['.heritage-collection-card img', '.heritage-entry-card > img']) {
    const block = heritageCssSource.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[\\s\\S]*?\\}`))[0];
    assert.match(block, /block-size:\s*auto;/);
    assert.match(block, /object-fit:\s*cover;/);
  }
});

test('collection counts use the records actually available', () => {
  assert.deepEqual(getHeritageCollectionCounts(records, ['Folktales', 'History', 'Poetry']), {
    Folktales: 2,
    History: 1,
    Poetry: 0,
  });
});
