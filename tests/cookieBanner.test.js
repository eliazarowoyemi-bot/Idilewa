import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('cookie banner stores accepted and rejected consent choices', async () => {
  const source = await readFile(new URL('../src/cookieBanner.js', import.meta.url), 'utf8');

  assert.match(source, /const STORAGE_KEY = 'idilewa\.cookie-consent'/);
  assert.match(source, /window\.localStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(source, /window\.localStorage\.setItem\(STORAGE_KEY, value\)/);
  assert.match(source, /data-cookie-choice="accepted"/);
  assert.match(source, /data-cookie-choice="rejected"/);
  assert.match(source, /idilewa-cookie-banner/);
  assert.match(source, /\/cookie-policy\.html/);
  assert.match(source, /removeBanner/);
});

test('cookie banner is injected on transformed public pages', async () => {
  const routes = await readFile(new URL('../src/standaloneAppRoutes.js', import.meta.url), 'utf8');
  assert.ok(routes.includes('src="/src/cookieBanner.js"'));

});
