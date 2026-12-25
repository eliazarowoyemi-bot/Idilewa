import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const polish = readFileSync(path.join(root, 'src/ui-polish.css'), 'utf8');
const pages = readdirSync(root).filter((name) => name.endsWith('.html'));

function rule(selector) {
  const index = polish.indexOf(selector);
  assert.notEqual(index, -1, `missing rule: ${selector}`);
  const open = polish.indexOf('{', index);
  const close = polish.indexOf('}', open);
  return polish.slice(open + 1, close);
}

test('every page loads the polish layer exactly once, before </head>', () => {
  assert.ok(pages.length >= 50, `expected the full page set, saw ${pages.length}`);
  for (const page of pages) {
    const html = readFileSync(path.join(root, page), 'utf8');
    const hits = html.split('ui-polish.css').length - 1;
    assert.equal(hits, 1, `${page} should link ui-polish.css once`);
    const link = html.indexOf('ui-polish.css');
    const headEnd = html.indexOf('</head>');
    const headless = headEnd === -1;
    if (!headless) assert.ok(link < headEnd, `${page} should link it inside <head>`);
  }
});

test('the brand lockup layer is on every page and keeps the polish budget', () => {
  const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
  for (const page of pages) {
    const html = readFileSync(path.join(root, page), 'utf8');
    assert.equal(html.split('brand.css').length - 1, 1, `${page} should link brand.css once`);
  }
  const brand = readFileSync(path.join(root, 'src/brand.css'), 'utf8');
  assert.match(brand, /\.idilewa-brand-lockup > \.idilewa-brand-word/);
});

test('text inputs are 16px so iOS never zooms on focus', () => {
  assert.match(polish, /input:not\(\[type="checkbox"\]\)[\s\S]*?\{[\s\S]*?font-size: 16px;/);
  assert.match(polish, /select,\s*textarea \{[\s\S]*?font-size: 16px;/);
});

test('controls and icon buttons meet the 44px tap target', () => {
  assert.match(polish, /--ui-tap: 44px;/);
  assert.match(polish, /--ui-control: 48px;/);
  assert.match(rule('.id-menu-btn,'), /min-height: var\(--ui-tap\)/);
  assert.match(polish, /:where\(button, a, \[role="button"\]\):where\(\[aria-label\][\s\S]*?min-height: var\(--ui-tap\)/);
});

test('radios and checkboxes keep a real hit area', () => {
  const block = polish.slice(polish.indexOf('input[type="checkbox"],\ninput[type="radio"]'));
  assert.match(block.slice(0, 400), /width: 20px !important/);
  assert.match(block.slice(0, 400), /accent-color: var\(--ui-brand\)/);
  assert.match(polish, /label:has\(> input\[type="radio"\]\)[\s\S]*?min-height: var\(--ui-tap\)/);
});

test('scroll is smooth but respects reduced motion', () => {
  assert.match(rule('html {'), /scroll-behavior: smooth/);
  assert.match(rule('html {'), /scroll-padding-top/);
  assert.match(polish, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?scroll-behavior: auto/);
  assert.match(polish, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?transition-duration: 0\.001ms !important/);
});

test('the page cannot scroll sideways', () => {
  assert.match(rule('body {'), /overflow-x: clip/);
  assert.match(polish, /img,\s*video,\s*canvas,\s*iframe,\s*embed,\s*object \{[\s\S]*?max-width: 100%/);
  // 100vw ignores the scrollbar and is the usual cause of sideways scroll.
  assert.doesNotMatch(polish, /100vw/);
});

test('focus is always visible and the drawer locks the page behind it', () => {
  assert.match(polish, /:focus-visible \{[\s\S]*?outline: var\(--ui-ring-width\) solid var\(--ui-ring\)/);
  assert.match(polish, /body:has\(\.id-drawer:popover-open\) \{\s*overflow: hidden;/);
});

test('the polish layer stays small and token driven', () => {
  assert.ok(polish.length < 12_000, `polish layer grew to ${polish.length} characters`);
  // Three for the checkbox size (to outrank legacy !important rules), four for
  // the reduced-motion override, one for print. Anything more needs a reason.
  const importants = (polish.match(/!important/g) || []).length;
  assert.ok(importants <= 8, `too many !important declarations: ${importants}`);
  assert.match(polish, /var\(--id-brand-primary, #1b4332\)/);
});

test('the brand tagline keeps its label size instead of inheriting the nav size', () => {
  const readable = readFileSync(path.join(root, 'styles/readable-text.css'), 'utf8');
  assert.match(readable, /body small \{ font-size: max\(13px, 0\.8rem\) !important; \}/);
  assert.match(readable, /\.id-brand__copy small,[\s\S]*?font-size: 9px !important/);
  assert.doesNotMatch(readable, /max\(12px, 0\.8em\)/);
});

test('the homepage splash is a welcome, not a gate', () => {
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  // It used to hold the whole page for 21 seconds before the visitor saw anything.
  assert.doesNotMatch(html, /}, 21000\);/);
  assert.match(html, /setTimeout\(dismissSplash, 2200\)/);
  assert.match(html, /'pointerdown', 'keydown', 'touchstart'/);
});

test('no tile links to a destination it does not have', () => {
  const sheet = readFileSync(path.join(root, 'src/createSheet.js'), 'utf8');
  const entries = [...sheet.matchAll(/\{ icon: '[^']*', [^}]*\}/g)].map((m) => m[0]);
  assert.ok(entries.length >= 11, `expected the tile catalog, saw ${entries.length}`);
  for (const entry of entries) {
    assert.match(entry, /href: '\/[^']*'/, `tile without a destination: ${entry}`);
  }
});

test('language cards do not depend on the visitor having an emoji font', () => {
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /class="emoji"><span class="lang-mark">\$\{l\.charAt\(0\)\}<\/span>/);
  assert.match(html, /#homeLanguages \.card \.lang-mark\{/);
});

test('the motion layer is on every page, after the polish layer', () => {
  const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
  assert.ok(pages.length >= 55, `expected every page, saw ${pages.length}`);
  for (const page of pages) {
    const html = readFileSync(path.join(root, page), 'utf8');
    const motion = html.indexOf('ui-motion.css');
    assert.ok(motion > -1, `${page} does not load the motion layer`);
    const polish = html.indexOf('ui-polish.css');
    if (polish > -1) assert.ok(motion > polish, `${page} loads motion before polish`);
  }
});

test('the motion layer lifts cards, keeps photos still and guards reduced motion', () => {
  const css = readFileSync(path.join(root, 'src/ui-motion.css'), 'utf8');
  assert.match(css, /translateY\(var\(--id-lift\)\)/);
  assert.match(css, /--id-lift: -2px/);
  assert.match(css, /:where\(\.card, \.tile, \.featureTile, \.photo, \.thumb\) img \{\s*transform: none;\s*transition: none;\s*\}/);
  assert.match(css, /:where\(a\.card, button\.card, \.card, \.tile, \.featureTile\):hover img \{\s*transform: none;\s*\}/);
  assert.doesNotMatch(css, /scale\(1\.03\)/);
  assert.match(css, /overflow: clip/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  // :where() keeps specificity at zero so pages keep their own hover styles
  assert.ok(!/[^)]\s\.card:hover/.test(css), 'card hover must stay inside :where()');
});

test('create tiles use drawn icons, not emoji glyphs', () => {
  const sheet = readFileSync(path.join(root, 'src/createSheet.js'), 'utf8');
  assert.match(sheet, /const ICONS = \{/);
  assert.match(sheet, /\$\{icon\(action\.icon\)\}/);
  assert.match(sheet, /\$\{icon\(idea\.icon\)\}/);
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(sheet), 'emoji left in the create sheet');
});

test('no page ships a skip link that can render as visible text', () => {
  const pages = readdirSync(root).filter((file) => file.endsWith('.html'));
  const offenders = pages.filter((file) => readFileSync(path.join(root, file), 'utf8').includes('id-skip-link'));
  assert.deepEqual(offenders, [], `pages still carrying a skip link: ${offenders.slice(0, 3).join(', ')}`);
});

test('the skip link is removed from the design system too', () => {
  const css = readFileSync(path.join(root, 'design-system.css'), 'utf8');
  assert.doesNotMatch(css, /id-skip-link|\.skip-link/);
});
