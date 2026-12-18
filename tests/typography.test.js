import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const typography = await readFile(new URL('../styles/typography.css', import.meta.url), 'utf8');
const systemCss = await readFile(new URL('../design-system.css', import.meta.url), 'utf8');
const stylesCss = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const aboutHtml = await readFile(new URL('../about.html', import.meta.url), 'utf8');
const viteConfig = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');
const packageJson = await readFile(new URL('../package.json', import.meta.url), 'utf8');

test('typography uses Fredoka for display and Nunito for body/UI', () => {
  assert.match(typography, /--font-display:\s*"Fredoka"/);
  assert.match(typography, /--font-sans:\s*"Nunito"/);
  assert.match(typography, /letter-spacing:\s*0\.053em/);
  assert.match(typography, /text-transform:\s*uppercase/);
  assert.match(typography, /text-transform:\s*lowercase/);
  assert.match(systemCss, /@import "\.\/styles\/typography\.css";/);
  assert.match(stylesCss, /@import "\.\/styles\/typography\.css";/);
  assert.match(systemCss, /--id-font-sans:\s*var\(--font-sans\)/);
});

test('every page loads Fredoka and Nunito from Google Fonts and no old fonts remain', () => {
  assert.match(viteConfig, /family=Fredoka:wght@600;700&family=Nunito:wght@400;500;700;800/);
  for (const [name, source] of [['index.html', indexHtml], ['about.html', aboutHtml], ['styles.css', stylesCss], ['design-system.css', systemCss]]) {
    assert.doesNotMatch(source, /Plus Jakarta|Plus\+Jakarta|fontsource|Fira Code|Space Grotesk|IBM Plex/i, name);
  }
  assert.doesNotMatch(packageJson, /fontsource/i);
});

test('the skip-to-content link is removed everywhere', async () => {
  for (const source of [indexHtml, aboutHtml, stylesCss, systemCss]) {
    assert.doesNotMatch(source, /skip-link|Skip to content|Skip to main content/i);
  }
  const files = (await readdir(new URL('../', import.meta.url))).filter((file) => file.endsWith('.html'));
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /skip-link|Skip to main content/i, file);
  }
});

test('Why Idilewa opens as a splash on the About page instead of the homepage', () => {
  assert.doesNotMatch(indexHtml, /valuePropsCarousel|Why Ìdíléwa\?/);
  assert.match(aboutHtml, /id="whySplash"/);
  assert.match(aboutHtml, /id="whySplashTitle"[^>]*>why ìdíléwa\?<\/h2>/);
  assert.match(aboutHtml, /src="\/src\/aboutWhySplash\.js"/);
  assert.match(aboutHtml, /class="why-splash-open"/);
});
