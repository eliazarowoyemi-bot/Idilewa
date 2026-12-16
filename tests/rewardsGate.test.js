import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/rewardsIntro.js', import.meta.url), 'utf8');
const homepage = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the reward card never invents numbers', () => {
  assert.doesNotMatch(source, /1240/);
  assert.doesNotMatch(source, /data-count="(?!0")\d+"/);
  assert.match(source, /data-stat="xp" data-count="0"/);
  assert.match(source, /data-stat="lessons" data-count="0"/);
  assert.match(source, /data-stat="streak" data-count="0"/);
});

test('the reward card never opens on a timer or on page load', () => {
  assert.doesNotMatch(source, /setTimeout\(\(\) => \{ autoOpen/);
  assert.doesNotMatch(source, /idilewa:intro:done/);
  assert.match(source, /const stats = await fetchLearnerRewardStats\(\);\s*\n\s*if \(!stats\) return;/);
});

test('only a signed-in learner with a completed lesson qualifies', () => {
  assert.match(source, /const LEARNER_ROLES = new Set\(\['child', 'adult'\]\)/);
  assert.match(source, /const userId = sessionData\?\.session\?\.user\?\.id;/);
  assert.match(source, /if \(!userId\) return null;/);
  assert.match(source, /if \(!LEARNER_ROLES\.has\(role\)\) return null;/);
  assert.match(source, /if \(lessons < 1\) return null;/);
  assert.match(source, /new Set\(\(progressResult\.data \|\| \[\]\)\.map\(\(row\) => row\.lesson_id\)/);
});

test('a failed lookup hides the card instead of guessing', () => {
  assert.match(source, /if \(!supabase\) return null;/);
  assert.match(source, /if \(profileResult\.error \|\| progressResult\.error \|\| !profileResult\.data\) return null;/);
  assert.match(source, /catch \(_\) \{\s*\n\s*return null;/);
});

test('badges are derived from the learner numbers', () => {
  assert.match(source, /if \(stats\.lessons >= 1\) list\.push/);
  assert.match(source, /if \(stats\.streak >= 7\) list\.push/);
  assert.doesNotMatch(source, /ICONS\.map/);
});

test('the card still opens once per session when it is earned', () => {
  assert.match(source, /sessionStorage\.getItem\('rewardsIntroShown'\)/);
  assert.match(source, /sessionStorage\.setItem\('rewardsIntroShown', '1'\)/);
  assert.match(source, /window\.openRewardsIntro = async/);
});

test('the homepage still loads the module exactly once', () => {
  const loads = homepage.match(/src="\.\/src\/rewardsIntro\.js"/g) || [];
  assert.equal(loads.length, 1);
});
