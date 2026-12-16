import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const systemCss = await readFile(new URL('../design-system.css', import.meta.url), 'utf8');
const stylesCss = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const subscriptionCss = await readFile(new URL('../styles/subscription-pages.css', import.meta.url), 'utf8');
const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');

/**
 * Token values as they stood before the UI system layer was added.
 * idilewa.com keeps its palette: new work extends it, it never repaints it.
 */
const LEGACY_TOKENS = {
  "--id-surface-canvas": "#FAFAF9",
  "--id-surface-card": "#FFFFFF",
  "--id-surface-well": "#F3F4F6",
  "--id-ink-primary": "#0F172A",
  "--id-ink-secondary": "#475569",
  "--id-border-hairline": "rgba(15, 23, 42, 0.08)",
  "--id-brand-primary": "#1b4332",
  "--id-brand-secondary": "#b08968",
  "--id-shadow-soft": "0 1px 2px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.03)",
  "--id-ease-ios": "cubic-bezier(0.22, 1, 0.36, 1)",
  "--id-forest": "#1b4332",
  "--id-forest-600": "#2d8a4e",
  "--id-forest-700": "#122e22",
  "--id-emerald-950": "#0F172A",
  "--id-cream": "#FAFAF9",
  "--id-ivory": "#FFFFFF",
  "--id-sand": "#e5eee7",
  "--id-stone-100": "#f4f7f5",
  "--id-stone-200": "rgba(15, 23, 42, 0.08)",
  "--id-stone-300": "rgba(15, 23, 42, 0.08)",
  "--id-ink": "#0F172A",
  "--id-ink-soft": "#475569",
  "--id-clay": "#b08968",
  "--id-sage-100": "#dce8dc",
  "--id-sage-200": "#c8dec9",
  "--id-leaf": "#2d8a4e",
  "--id-font-sans": "\"Plus Jakarta Sans Variable\", \"Plus Jakarta Sans\", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif",
  "--id-radius-sm": "10px",
  "--id-radius-md": "14px",
  "--id-radius-lg": "20px",
  "--id-radius-xl": "26px",
  "--id-shadow-ambient": "0 1px 2px rgba(19, 42, 31, 0.04), 0 10px 30px -16px rgba(19, 42, 31, 0.22)",
  "--id-shadow-lift": "0 2px 4px rgba(19, 42, 31, 0.05), 0 18px 40px -20px rgba(19, 42, 31, 0.3)",
  "--id-inset-highlight": "inset 0 1px 0 rgba(255, 255, 255, 0.18)",
  "--id-ease": "cubic-bezier(0.32, 0.72, 0, 1)",
  "--id-ease-spring": "cubic-bezier(0.22, 1.4, 0.36, 1)",
  "--id-dur-fast": "150ms",
  "--id-dur": "240ms",
  "--id-dur-slow": "520ms",
  "--id-page-max": "1280px",
  "--id-radius-card": "20px",
  "--id-radius-control": "9999px",
  "--id-space-card": "20px",
  "--id-i-arrow-r": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14'/%3E%3Cpath d='m13 6 6 6-6 6'/%3E%3C/svg%3E\")",
  "--id-i-arrow-ur": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 17 17 7'/%3E%3Cpath d='M7 7h10v10'/%3E%3C/svg%3E\")",
  "--id-i-mic": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z'/%3E%3Cpath d='M19 10v2a7 7 0 0 1-14 0v-2'/%3E%3Cpath d='M12 19v3'/%3E%3C/svg%3E\")",
  "--id-i-code": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m16 18 6-6-6-6'/%3E%3Cpath d='m8 6-6 6 6 6'/%3E%3C/svg%3E\")",
  "--id-i-chat": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'/%3E%3C/svg%3E\")",
  "--id-i-book": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 7v14'/%3E%3Cpath d='M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'/%3E%3C/svg%3E\")",
  "--id-i-pause": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='black'%3E%3Crect x='6' y='4' width='4' height='16' rx='1'/%3E%3Crect x='14' y='4' width='4' height='16' rx='1'/%3E%3C/svg%3E\")",
  "--id-i-play": "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='black'%3E%3Cpath d='M7 4l13 8-13 8z'/%3E%3C/svg%3E\")",
  "--id-chrome-shadow": "0 12px 28px -26px color-mix(in srgb, var(--id-ink) 70%, transparent)",
  "--id-radius-nested": "12px",
  "--id-shadow-card": "0 1px 2px rgba(0,0,0,0.04), 0 8px 24px rgba(0,0,0,0.06)"
};

/** Dark mode has no precedent in the light palette, so its surfaces are new. */
const DARK_MODE_ALLOWLIST = new Set([
  '#0b1410', '#111c17', '#16241e', '#f3f7f5', '#a9bab1',
  '#16281f', '#241d17', '#2a2213', '#2c1618',
]);

function firstDeclarations(css) {
  const found = new Map();
  for (const [, name, value] of css.matchAll(/(--id-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    if (!found.has(name)) found.set(name, value.trim());
  }
  return found;
}

function hexesIn(text) {
  return new Set([...text.matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => `#${m[1].toLowerCase()}`));
}

test('no legacy token value has been altered', () => {
  const current = firstDeclarations(systemCss);
  const changed = [];
  for (const [name, value] of Object.entries(LEGACY_TOKENS)) {
    if (current.get(name) !== value) changed.push(`${name}: ${value} -> ${current.get(name)}`);
  }
  assert.deepEqual(changed, [], 'legacy design tokens must keep their exact values');
});

test('every new colour token already exists in the live palette', () => {
  const palette = new Set([
    ...hexesIn(stylesCss),
    ...hexesIn(subscriptionCss),
    ...hexesIn(indexHtml),
    ...hexesIn(systemCss.slice(0, systemCss.indexOf('Idilewa UI system v2'))),
  ]);
  const current = firstDeclarations(systemCss);
  const foreign = [];
  for (const [name, value] of current) {
    if (Object.hasOwn(LEGACY_TOKENS, name)) continue;
    const match = value.match(/^#([0-9a-fA-F]{6})$/);
    if (!match) continue;
    const hex = `#${match[1].toLowerCase()}`;
    if (palette.has(hex) || DARK_MODE_ALLOWLIST.has(hex)) continue;
    foreign.push(`${name}: ${hex}`);
  }
  assert.deepEqual(foreign, [], 'new colours must be sampled from the existing palette');
});

test('the pilot surfaces use the brand forest and its pale green wash', () => {
  assert.match(systemCss, /--id-brand-primary: #1b4332/);
  assert.match(systemCss, /--id-leaf-soft: #e8f6f0/);
  assert.match(systemCss, /--id-forest-800: #122e22/);
  assert.match(systemCss, /--id-danger: #a63c30/);
  assert.match(systemCss, /--id-danger-soft: #fff2ef/);
});

test('dark mode never repaints a page that did not opt in', () => {
  assert.match(systemCss, /@media \(prefers-color-scheme: dark\) \{\s*\.id-page \{/);
  assert.doesNotMatch(systemCss, /prefers-color-scheme: dark\) \{\s*:root/);
});
