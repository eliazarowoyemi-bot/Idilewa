import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.join(import.meta.dirname, '..');
const app = readFileSync(path.join(root, 'app.js'), 'utf8');
const skin = readFileSync(path.join(root, 'src/dashboardSkin.css'), 'utf8');
const pages = readdirSync(root).filter((f) => f.endsWith('.html'));

test('the parent sign-in route renders a card instead of an empty page', () => {
  assert.ok(!/if \(page === 'parent-login' \|\| page === 'parent-signup'\) return '';/.test(app),
    'parent-login must not return empty markup');
  assert.match(app, /if \(page === 'parent-login'\) return renderParentAccess\('signin'\);/);
  assert.match(app, /if \(page === 'parent-signup'\) return renderParentAccess\('signup'\);/);
  assert.match(app, /data-action="parent-auth-open"/);
  assert.match(app, /openAuthDialog\(\{ role: 'parent', mode: authMode \}\)/);
});

test('the first paint no longer waits on the session check', () => {
  const paint = app.indexOf('syncHeaderScroll();\n  render();');
  const restore = app.indexOf('await restoreAuthSession();');
  assert.ok(paint > 0, 'render() must run before the session check');
  assert.ok(paint < restore, 'render() must come before await restoreAuthSession()');
});

test('every page except the homepage shell loads the dashboard skin', () => {
  const missing = pages.filter((file) => {
    if (file === 'index.html') return false;
    const html = readFileSync(path.join(root, file), 'utf8');
    if (!html.includes('</head>')) return false;
    return !html.includes('dashboardSkin.css');
  });
  assert.deepEqual(missing, [], `pages missing the skin: ${missing.join(', ')}`);
});

test('the skin never touches the homepage shell', () => {
  assert.match(skin, /body:not\(\.id-app\)/);
  assert.ok(!/^\s*body\s*\{/m.test(skin), 'no bare body rule that would restyle the homepage');
  assert.match(skin, /--id-forest: #1b4332/);
  assert.match(skin, /--id-canvas: #fafaf9/);
});

test('the skin covers the dashboard vocabulary', () => {
  for (const selector of ['.family-panel', '.family-button', '.family-child-card', '.hero', '.pill', '.modal-card', '.skeleton']) {
    assert.ok(skin.includes(selector), `skin is missing ${selector}`);
  }
  assert.match(skin, /min-height: 46px/);
  assert.match(skin, /:focus-visible/);
  assert.match(skin, /prefers-reduced-motion/);
});

test('the parent dashboard header matches the reference lockup', () => {
  assert.match(app, /class="family-topbar-mark"/);
  assert.match(app, /class="family-welcome-line"/);
  assert.match(app, /class="family-welcome-greet">Welcome back,/);
  assert.match(app, /class="family-welcome-toggle" href="#\/parent-settings"/);
  assert.match(skin, /\.family-topbar-mark \{/);
  assert.match(skin, /\.family-welcome-toggle \{/);
  assert.match(skin, /border: 2px solid #2f9e44/);
});

test('the parent dashboard hero carries the reference banner', () => {
  assert.match(app, /class="family-parent-hero"/);
  assert.match(app, /class="family-parent-hero-pill">\$\{icon\('people', 15\)\} Parent dashboard/);
  assert.match(app, /class="family-parent-hero-swoosh"/);
  assert.match(app, /stroke="#F5C242"/);
  assert.match(app, /src="\/assets\/african-kids-friends\.jpg"/);
  assert.match(skin, /\.family-parent-hero \{/);
  assert.match(skin, /grid-template-areas:\s*\n\s*'home \. actions'/);
});

test('no preview-only auth stub ships', () => {
  assert.ok(!app.includes('__preview_parent'));
  const supabase = readFileSync(path.join(root, 'src/supabaseClient.js'), 'utf8');
  assert.ok(!supabase.includes('__preview_parent'));
});
