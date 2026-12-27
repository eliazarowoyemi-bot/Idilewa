import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const support = await readFile(new URL('../src/supportAssistant.css', import.meta.url), 'utf8');

function navSource() {
  const start = app.search(/function renderMobileNav\(page[^)]*\) \{/);
  assert.ok(start > 0, 'the tab bar is built in renderMobileNav');
  const end = app.indexOf('function renderFooter(', start);
  assert.ok(end > start, 'the bar code ends before the footer');
  return app.slice(start, end);
}

function tabBarCss() {
  const start = styles.indexOf('Phone tab bar');
  assert.ok(start > 0, 'the tab bar has one home in styles.css');
  return styles.slice(start);
}

test('the phone tab bar is four destinations plus a face', () => {
  const nav = navSource();
  const routes = [...nav.matchAll(/route: '([a-z_-]+)', label: '([A-Za-z]+)'/g)].map(([, route, label]) => [route, label]);
  assert.deepEqual(routes, [
    ['index', 'Home'],
    ['voice_lessons', 'Learn'],
    ['heritage-library', 'Explore'],
    ['families', 'Family'],
  ]);
  assert.match(nav, /mobile-tab-avatar/, 'the last slot is the profile face');
  assert.match(nav, /href="#\/profile"/, 'and it opens the profile');
  assert.match(nav, /data-route="profile"/, 'through the router, not a page reload');
});

test('each tab is a link with a name, an icon, and a current marker', () => {
  const nav = navSource();
  assert.match(nav, /class="mobile-tab mobile-navigation-item/, 'the shared tab classes drive both looks and tests');
  assert.match(nav, /aria-label="\$\{esc\(item\.label\)\}"/, 'the icon-only bar keeps a spoken name');
  assert.match(nav, /<span class="mobile-tab-label">/, 'the label stays in the markup for assistive tech');
  assert.match(nav, /aria-current="page"/, 'the current tab is marked, not only coloured');
  assert.match(nav, /icon\(item\.ico, 22\)/, 'icons render at the bar size');
});

test('the face falls back from photo to initials to a plain figure', () => {
  const nav = navSource();
  const photo = nav.indexOf('mobile-tab-face" src=');
  const initials = nav.indexOf('mobile-tab-face-initials');
  const guest = nav.indexOf('mobile-tab-face-guest');
  assert.ok(photo > 0 && initials > photo && guest > initials, 'photo, then initials, then a figure');
  assert.match(nav, /user\?\.avatar/, 'the picture comes from the signed-in account');
  assert.match(nav, /alt=""/, 'the face is decoration next to the spoken name');
});

test('the bar is one dark floating pill across every page', () => {
  const css = tabBarCss();
  assert.match(css, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/, 'five even slots');
  assert.match(css, /height: 60px;/, 'a compact pill');
  assert.match(css, /border-radius: 999px;/, 'fully rounded ends');
  assert.match(css, /#2A2D33/, 'dark charcoal, not the old cream');
  assert.match(css, /inset: auto 12px calc\(10px \+ env\(safe-area-inset-bottom\)\) 12px;/, 'floats clear of the bottom edge and the home bar');
  assert.doesNotMatch(styles, /rgba\(251, 248, 238/, 'the cream pill is gone');
  assert.doesNotMatch(css, /border-top: 1px solid rgba\(15, 23, 42, 0\.08\)/, 'no full-width bar with a hairline top edge');
});

test('the active tab is a cap of light, not a coloured underline', () => {
  const css = tabBarCss();
  assert.match(css, /background: rgba\(255, 255, 255, 0\.16\)/, 'the current tab sits in a soft cap');
  assert.match(css, /content: none;/, 'the old green underline is switched off');
  assert.doesNotMatch(css, /border-block-end: 2px solid/, 'no underline anywhere in the bar');
  assert.match(css, /body \.mobile-nav \.mobile-navigation-item\[aria-current="page"\][\s\S]{0,200}color: #FFFFFF/, 'the icon goes full white');
});

test('icons only, with the text kept for screen readers', () => {
  const css = tabBarCss();
  assert.match(css, /\.mobile-tab-label \{\s*position: absolute;[\s\S]{0,200}clip-path: inset\(50%\);/, 'labels are visually hidden, not deleted');
  assert.match(css, /\.icon \{\s*width: 24px;\s*height: 24px;/, 'icons carry the bar');
  assert.match(css, /stroke-width: 2;/, 'a steady stroke weight across the set');
});

test('the bar stays reachable and quiet on a phone', () => {
  const css = tabBarCss();
  assert.match(css, /min-width: 44px;[\s\S]{0,80}height: 48px;/, 'every tab clears a 44px touch target');
  assert.match(css, /-webkit-tap-highlight-color: transparent;/, 'no grey flash on tap');
  assert.match(css, /:active \{ transform: scale\(0\.96\); \}/, 'a press that answers back');
  assert.match(css, /body \.mobile-nav \.mobile-navigation-item:focus-visible \{\s*outline: 2px solid/, 'a visible focus ring');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/, 'motion is optional');
  assert.match(css, /@media \(forced-colors: active\)/, 'and it survives high contrast');
  assert.match(css, /padding-bottom: calc\(116px \+ env\(safe-area-inset-bottom\)\)/, 'page content clears the pill');
});

test('the support bubble sits above the taller pill', () => {
  assert.match(support, /bottom: calc\(90px \+ env\(safe-area-inset-bottom, 0px\)\);/, 'the launcher no longer tucks under the bar');
  assert.match(support, /bottom: calc\(166px \+ env\(safe-area-inset-bottom, 0px\)\);/, 'and neither does its panel');
});
