import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);

async function missing(name) {
  await assert.rejects(access(new URL(name, root)));
}

test('the retired profile and welcome pages are gone from the project', async () => {
  for (const file of ['profile.html', 'welcome.html', 'src/welcomePage.js', 'styles/welcome.css']) {
    await missing(file);
  }
});

test('the root splash opens the journey front door, not the retired welcome page', async () => {
  const index = await readFile(new URL('index.html', root), 'utf8');
  assert.match(index, /window\.location\.replace\('\/journey'\)/);
  assert.doesNotMatch(index, /window\.location\.replace\('\/welcome'\)/);
});

test('the retired routes permanently redirect to their live replacements', async () => {
  const config = JSON.parse(await readFile(new URL('vercel.json', root), 'utf8'));
  const redirects = new Map(config.redirects.map(({ source, destination }) => [source, destination]));
  assert.equal(redirects.get('/profile'), '/learner-portal.html');
  assert.equal(redirects.get('/profile.html'), '/learner-portal.html');
  assert.equal(redirects.get('/welcome'), '/journey');
  assert.equal(redirects.get('/welcome.html'), '/journey');
});

test('site links point at the live learner workspace', async () => {
  const navigation = await readFile(new URL('src/siteNav.js', root), 'utf8');
  const footer = await readFile(new URL('src/siteFooterMarkup.js', root), 'utf8');
  assert.match(navigation, /\/learner-portal\.html/);
  assert.match(footer, /\/learner-portal\.html/);
  assert.doesNotMatch(navigation, /\/profile\.html/);
  assert.doesNotMatch(footer, /\/profile\.html/);
});
