import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSiteBottomNavigationMarkup,
  createSiteFooterMarkup,
} from '../src/siteFooterMarkup.js';

test('shared footer uses the homepage brand lockup and information structure', () => {
  const footer = createSiteFooterMarkup();

  assert.match(footer, /src="\/assets\/idilewa-mark\.png"/);
  assert.match(footer, /<span class="idilewa-brand-word">Ìdíléwa<\/span>/);
  assert.doesNotMatch(footer, /class="idilewa-brand-lockup" aria-hidden="true"/);
  assert.match(footer, /About Us[\s\S]*Quick Links[\s\S]*Get Connected/);
  assert.match(footer, /Social Profile Links Will Be Added When Verified/);
  assert.match(footer, /Start Learning Now/);
  assert.doesNotMatch(footer, /🌳/);
});

test('shared footer delegates app routes while keeping static-page fallbacks', () => {
  const footer = createSiteFooterMarkup((item, fallback) => (
    item.key === 'home' ? '<a href="#/index" data-route="index">Home</a>' : fallback(item)
  ));

  assert.match(footer, /href="#\/index" data-route="index"/);
  assert.match(footer, /href="\/faq\.html"/);
  assert.match(footer, /href="\/development-center\.html"/);
  assert.match(footer, /href="\/privacy"/, 'the footer must link to the privacy policy');
});

test('mobile primary navigation has four labelled destinations and one current page', () => {
  const navigation = createSiteBottomNavigationMarkup('explore');
  const links = [...navigation.matchAll(/<a class="idilewa-mobile-tab[^"]*" href="([^"]+)"([^>]*)>/g)];

  assert.equal(links.length, 4);
  assert.match(navigation, /aria-label="Primary navigation"/);
  assert.match(navigation, /href="\/voice_lessons\.html"/);
  assert.match(navigation, /href="\/heritage-library"/);
  assert.match(navigation, /href="\/learner-portal\.html"/);
  assert.match(navigation, /href="\/parents\.html#\/parent-login"/);
  assert.equal(links.filter(([, , attributes]) => attributes.includes('aria-current="page"')).length, 1);
  assert.match(navigation, /Explore<\/span>/);
});

test('the shared footer spans the portal grid instead of being crushed into the sidebar', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const page of ['educator-portal.html', 'learner-portal.html', 'tutor-workspace.html']) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.match(html, /\.shell>footer/, `${page} must let the footer span the grid`);
    assert.match(html, /grid-column:1\/-1/, `${page} must clear the sidebar column`);
  }
});

test('the shared footer leaves account deletion to the profile settings', () => {
  const footer = createSiteFooterMarkup();
  assert.doesNotMatch(footer, /delete-account/, 'deleting an account is a settings decision, not a footer link');
  assert.doesNotMatch(footer, /Delete Account/);
});
