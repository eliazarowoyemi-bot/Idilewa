import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.join(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/ui-night.css'), 'utf8');
const js = readFileSync(path.join(root, 'src/ui-night.js'), 'utf8');
const home = readFileSync(path.join(root, 'index.html'), 'utf8');

test('the night skin is scoped so a page must opt in', () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const leaks = bare
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(body|html|h1|h2|h3|\.hero|\.featureTile|\.sectionTitle)[\s,{:]/.test(line));
  assert.deepEqual(leaks, [], `unscoped selectors: ${leaks.slice(0, 3).join(' ')}`);
  assert.match(js, /document\.documentElement\.classList\.add\('id-night'\)/);
});

test('the homepage opts into the skin and its behaviour', () => {
  assert.match(home, /<link rel="stylesheet" href="\.\/src\/ui-night\.css"/);
  assert.match(home, /<script type="module" src="\.\/src\/ui-night\.js">/);
});

test('the mobile tab bar carries four labelled destinations', () => {
  const tabs = js.match(/\{ label: '/g) || [];
  assert.equal(tabs.length, 4);
  for (const label of ['Home', 'Learn', 'Create', 'Code']) {
    assert.ok(js.includes(`label: '${label}'`), `${label} tab missing`);
  }
  assert.doesNotMatch(js, /label: 'Tutors'/, 'the tutor marketplace tab is gone');
  assert.match(css, /\.id-tabbar__item\[aria-current='page'\]/);
});

test('the skin respects reduced motion and never leaves content hidden', () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(js, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(js, /setTimeout\(\(\) => targets\.forEach/);
  assert.match(css, /\.featureGrid \{\s*opacity: 1 !important/);
});
