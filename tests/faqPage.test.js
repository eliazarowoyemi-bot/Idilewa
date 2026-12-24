import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('FAQ route includes the supplied search, category, language, and accordion behaviors', async () => {
  const page = await readFile(new URL('../faq.html', import.meta.url), 'utf8');
  const client = await readFile(new URL('../src/faq.js', import.meta.url), 'utf8');
  const knowledge = await readFile(new URL('../src/faqKnowledge.js', import.meta.url), 'utf8');
  const vite = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(vite, /'faq'/);
  assert.match(page, /id="faqSearch"/);
  assert.match(page, /id="faqCategories"/);
  assert.match(page, /id="faqLanguage"/);
  assert.match(page, /faqLanguageSelect\.dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\)/);
  assert.match(page, /faqLanguageMobile\.addEventListener\('change'/);
  assert.match(client, /setAttribute\('aria-expanded'/);
  assert.match(client, /No Matching Questions/);
  assert.match(client, /English answer shown|fallback/);
});

test('FAQ answers describe the current tutor availability and family approval flow honestly', async () => {
  const knowledge = await readFile(new URL('../src/faqKnowledge.js', import.meta.url), 'utf8');
  assert.match(knowledge, /not currently enabled/);
  assert.match(knowledge, /points are added only after parent approval/);
  assert.match(knowledge, /Premium Learner is £9\.99 a month or £99\.99 a year/);
  assert.doesNotMatch(knowledge, /Yes! Ìdíléwa provides a student–tutor messaging experience/);
});
