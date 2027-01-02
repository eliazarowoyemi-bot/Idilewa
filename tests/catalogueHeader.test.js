import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { setMenuOpen, wireCatalogueHeader } from '../src/catalogueHeader.js';

const root = path.join(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const headerCss = read('src/catalogueHeader.css');
const designSystemCss = read('design-system.css');
const polishCss = read('src/ui-polish.css');
const headerJs = read('src/catalogueHeader.js');
const coursesHtml = read('courses.html');
const heritageHtml = read('heritage-library.html');

function fakeElement(attributes = {}) {
  const listeners = new Map();
  return {
    attributes: { ...attributes },
    hidden: false,
    focused: false,
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    getAttribute(name) {
      return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
    },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      const handler = listeners.get(type);
      if (handler) handler(event);
    },
    focus() {
      this.focused = true;
    },
  };
}

function fakeHeader() {
  const toggle = fakeElement({ 'aria-expanded': 'false' });
  const menu = fakeElement();
  menu.hidden = true;
  const header = fakeElement();
  header.querySelector = (selector) => {
    if (selector === '[data-idch-toggle]') return toggle;
    if (selector === '[data-idch-menu]') return menu;
    return null;
  };
  const documentListeners = new Map();
  const documentObject = {
    querySelector: (selector) => (selector === '[data-idch]' ? header : null),
    addEventListener(type, handler) {
      documentListeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      const handler = documentListeners.get(type);
      if (handler) handler(event);
    },
  };
  return { documentObject, header, toggle, menu };
}

test('the menu starts closed and announces its state', () => {
  const { documentObject, toggle, menu } = fakeHeader();
  const wired = wireCatalogueHeader(documentObject);

  assert.ok(wired, 'the header is wired');
  assert.equal(menu.hidden, true, 'the panel is hidden');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle.getAttribute('aria-label'), 'Open site menu');
});

test('the toggle opens and closes the panel', () => {
  const { documentObject, toggle, menu } = fakeHeader();
  wireCatalogueHeader(documentObject);

  toggle.dispatch('click');
  assert.equal(menu.hidden, false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.getAttribute('aria-label'), 'Close site menu');

  toggle.dispatch('click');
  assert.equal(menu.hidden, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle.getAttribute('aria-label'), 'Open site menu');
});

test('a chosen link, a click outside and Escape all close the panel', () => {
  const { documentObject, toggle, menu } = fakeHeader();
  wireCatalogueHeader(documentObject);

  toggle.dispatch('click');
  menu.dispatch('click', { target: { closest: (selector) => (selector === 'a' ? {} : null) } });
  assert.equal(menu.hidden, true, 'a link closes the menu');

  toggle.dispatch('click');
  documentObject.dispatch('click', { target: { closest: () => null } });
  assert.equal(menu.hidden, true, 'an outside click closes the menu');

  toggle.dispatch('click');
  let prevented = false;
  documentObject.dispatch('keydown', { key: 'Escape', preventDefault() { prevented = true; } });
  assert.equal(menu.hidden, true, 'Escape closes the menu');
  assert.equal(prevented, true, 'Escape is handled, not passed on');
  assert.equal(toggle.focused, true, 'focus returns to the button');
});

test('a click inside the bar leaves the panel alone', () => {
  const { documentObject, toggle, menu } = fakeHeader();
  wireCatalogueHeader(documentObject);
  toggle.dispatch('click');

  documentObject.dispatch('click', { target: { closest: (selector) => (selector === '[data-idch]' ? {} : null) } });
  assert.equal(menu.hidden, false, 'the panel stays open');
});

test('setMenuOpen ignores a page without the header', () => {
  assert.equal(setMenuOpen(null, null, true), undefined);
  assert.equal(wireCatalogueHeader({ querySelector: () => null }), null);
});

test('the header script never navigates and only touches the menu', () => {
  assert.doesNotMatch(headerJs, /location\.(assign|replace|href)/);
  assert.match(headerJs, /aria-expanded/);
  assert.match(headerJs, /aria-label/);
  assert.match(headerJs, /Escape/);
  assert.match(headerJs, /data-idch-menu/);
});

test('the stylesheet keeps the bar, a 44px toggle and the reduced-motion opt-out', () => {
  assert.match(headerCss, /\.idch \{[\s\S]*?position: sticky;/);
  assert.match(headerCss, /\.idch \.idch__toggle \{[\s\S]*?min-height: 44px;/);
  assert.match(headerCss, /\.idch \.idch__group a \{[\s\S]*?min-height: 44px;/);
  assert.match(headerCss, /\.idch \.idch__cta \{[\s\S]*?min-height: 44px;/);
  assert.match(headerCss, /\.idch :focus-visible \{ outline: 3px solid #14643a;/);
  assert.match(headerCss, /\.idch__menu\[hidden\] \{ display: none; \}/);
  assert.match(headerCss, /@media \(max-width: 560px\)/);
  assert.match(headerCss, /prefers-reduced-motion/);
  assert.doesNotMatch(headerCss, /text-transform:\s*(uppercase|lowercase)/i);
});

for (const [name, html, current] of [
  ['courses', coursesHtml, '/courses'],
  ['heritage library', heritageHtml, '/heritage-library'],
]) {
  test(`the ${name} page carries the shared header and no second link row`, () => {
    assert.match(html, /<header class="idch" data-idch>/);
    assert.match(html, /<link rel="stylesheet" href="\.\/src\/catalogueHeader\.css">/);
    assert.match(html, /<script type="module" src="\/src\/catalogueHeader\.js"><\/script>/);
    assert.match(html, /class="idilewa-brand-lockup"><img src="\/assets\/idilewa-mark\.png"/);
    assert.match(html, /<span class="idilewa-brand-word">Ìdíléwa<\/span>/);
    assert.match(html, /data-idch-toggle aria-expanded="false" aria-controls="siteMenu"/);
    assert.match(html, /<nav class="idch__menu" id="siteMenu" data-idch-menu aria-label="Site menu" hidden>/);
    assert.match(html, new RegExp(`<a href="${current}" aria-current="page">`));
    assert.match(html, /class="idch__foot"/);

    assert.doesNotMatch(html, /class="nav-links"/, 'the old wrapping row is gone');
    assert.doesNotMatch(html, /class="brand"/, 'the old wordmark block is gone');
  });
}

test('the courses menu keeps the filter shortcuts the page binds', () => {
  for (const selector of ['data-mode="Live classes"', 'data-mode="Tutor-led"', 'data-category="Explore More Learning"']) {
    assert.match(coursesHtml, new RegExp(selector), `${selector} stays in the menu`);
  }
  assert.match(coursesHtml, /href="#catalogue" data-mode="Live classes"/);
});

test('the root never becomes a scroll container under the sticky bar', () => {
  // overflow-x: hidden on html or body turns the root into a scroll container,
  // and a position: sticky header inside the page then scrolls away.
  for (const [name, css] of [['design-system.css', designSystemCss], ['ui-polish.css', polishCss]]) {
    assert.doesNotMatch(css, /overflow-x:\s*hidden/, `${name} must clip, not hide`);
  }
  assert.match(designSystemCss, /html, body \{ overflow-x: clip; \}/);
  assert.match(polishCss, /overflow-x: clip/);
});

test('every destination is inside the menu, not beside it', () => {
  const bar = coursesHtml.slice(coursesHtml.indexOf('<div class="idch__bar">'), coursesHtml.indexOf('<nav class="idch__menu"'));
  const links = bar.match(/<a /g) || [];
  assert.equal(links.length, 2, 'the bar holds the brand and one call to action');
});
