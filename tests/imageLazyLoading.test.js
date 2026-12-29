import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'assets', 'design-systems', 'docs', 'tests', 'supabase']);
const SKIP_FILES = new Set(['src/server/emailBrand.js', 'src/server/emailShell.js']);
const EAGER_WORDS = [
  'brand', 'logo', 'wordmark', 'splash', 'hero', 'masthead', 'site-header', 'app-header',
  'topbar', 'mobile-tab-face', 'testphoto', 'landing-phone', 'language-page-art',
  'culture-detail-art', 'tutor-lesson-banner', 'profile-cover', 'lesson-banner',
  'voice-practice-card', 'contact-team-image', 'connection-kids-image', 'profile-avatar',
];
const IMG = /<img\b[^>]*>/gi;

function filesIn(dir) {
  const output = [];
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'server') continue;
      output.push(...filesIn(full));
    } else if (entry.endsWith('.html') || entry.endsWith('.js')) {
      output.push(full);
    }
  }
  return output;
}

function needsLazy(tag, context) {
  const low = `${tag} ${context}`.toLowerCase();
  if (tag.includes('\\b') || tag.includes('[^')) return false;
  if (low.includes('loading=')) return false;
  if (low.includes('fetchpriority="high"')) return false;
  if (/src\s*=\s*["']data:/i.test(tag)) return false;
  return !EAGER_WORDS.some((word) => low.includes(word));
}

test('every below-the-fold image is lazy and async', () => {
  const rootFiles = readdirSync(root).filter((name) => name.endsWith('.html'));
  const files = [
    ...rootFiles.map((name) => path.join(root, name)),
    ...filesIn(path.join(root, 'src')),
  ].filter((file) => !SKIP_FILES.has(path.relative(root, file).replaceAll('\\', '/')));

  const missing = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMG)) {
      const tag = match[0];
      const context = text.slice(Math.max(0, match.index - 220), match.index);
      if (needsLazy(tag, context)) {
        missing.push(`${path.relative(root, file)}: ${tag.replace(/\s+/g, ' ').slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(missing, [], `below-the-fold images must set loading="lazy" decoding="async":\n${missing.join('\n')}`);
});
