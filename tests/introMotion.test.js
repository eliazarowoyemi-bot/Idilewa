import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const introSource = await readFile(new URL('../src/introMotion.js', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

test('brand intro resolves Supabase roles and routes through existing Idilewa destinations', () => {
  assert.match(introSource, /supabase\.auth\.getSession/);
  assert.match(introSource, /\.select\('role'\)/);
  assert.match(introSource, /case 'parent':[\s\S]*?#\/parent-dashboard/);
  assert.match(introSource, /case 'educator':[\s\S]*?#\/tutor-profile/);
  assert.match(introSource, /case 'child':[\s\S]*?#\/profile/);
});

test('brand intro runs for five seconds, supports skip and reduced motion', () => {
  assert.match(introSource, /duration: 4\.3/);
  assert.match(introSource, /duration: 0\.6/);
  assert.match(introSource, /prefers-reduced-motion/);
  assert.match(introSource, /idilewa-intro-skip/);
  assert.match(appSource, /mountIdilewaIntroMotion/);
});

test('voice lessons unlock sequentially after the previous lesson completes', () => {
  assert.match(appSource, /Complete the previous lesson first/);
  assert.match(appSource, /index === 0 \|\| Boolean\(previousLesson && state\.trainer\.completed/);
  assert.match(appSource, /nextUnlocked = currentIndex < lessons\.length - 1 && currentCompleted/);
  assert.match(appSource, /Lesson completed\. The next lesson is now unlocked/);
});

test('parent tutor and child account surfaces keep visible sign-out actions', () => {
  assert.match(appSource, /family-account-security[\s\S]*?Sign out/);
  assert.match(appSource, /Account security[\s\S]*?Sign out/);
  assert.match(appSource, /profile-sign-out/);
});
