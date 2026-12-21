import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/siteNav.js', import.meta.url), 'utf8');

test('homepage and feature artwork use the v5 asset manifest', () => {
  assert.match(source, /import \{ V5_ASSETS \} from '\.\/v5Assets\.js';/);
  for (const [symbol, key, size] of [
    ['landingHomeHero', 'journey', 'full'],
    ['landingFeatureVoice', 'vocabulary', 'sm'],
    ['landingFeatureCode', 'coding', 'sm'],
    ['landingFeatureAi', 'conversation', 'sm'],
    ['landingFeatureHeritage', 'heritage', 'sm'],
  ]) {
    assert.match(source, new RegExp(`const ${symbol}Url = V5_ASSETS\\.${key}\\.${size};`));
  }

  assert.match(source, /heroIllustration\.src = landingHomeHeroUrl/);
  assert.doesNotMatch(source, /['"]\/assets\/landing-(?:home-hero|feature-(?:voice|code|ai|heritage))\.webp['"]/);
});
