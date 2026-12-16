import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const intro = await readFile(new URL('../src/rewardsIntro.js', import.meta.url), 'utf8');
const gate = await readFile(new URL('../src/learnerRewardEligibility.js', import.meta.url), 'utf8');
const homepage = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the reward card never invents numbers', () => {
  assert.doesNotMatch(intro, /1240/);
  assert.doesNotMatch(intro, /data-count="(?!0")\d+"/);
  assert.match(intro, /data-stat="xp" data-count="0"/);
  assert.match(intro, /data-stat="lessons" data-count="0"/);
  assert.match(intro, /data-stat="streak" data-count="0"/);
});

test('the reward card never opens on a timer or on page load', () => {
  assert.doesNotMatch(intro, /setTimeout\(\(\) => \{ autoOpen/);
  assert.doesNotMatch(intro, /idilewa:intro:done/);
  assert.match(intro, /const stats = await fetchLearnerRewardStats\(\);\s*\n\s*if \(!stats\) return;/);
});

test('only a signed-in learner with a completed lesson qualifies', () => {
  assert.match(gate, /export const LEARNER_ROLES = new Set\(\['child', 'adult'\]\)/);
  assert.match(gate, /const userId = sessionData\?\.session\?\.user\?\.id;/);
  assert.match(gate, /if \(!userId\) return null;/);
  assert.match(gate, /if \(!LEARNER_ROLES\.has\(role\)\) return null;/);
  assert.match(gate, /if \(lessons < 1\) return null;/);
  assert.match(gate, /new Set\(\(progressResult\.data \|\| \[\]\)\.map\(\(row\) => row\.lesson_id\)/);
});

test('the numbers are read from the learner own rows', () => {
  assert.match(gate, /from\('profiles'\)\.select\('role,points,streak'\)/);
  assert.match(gate, /from\('progress'\)\.select\('lesson_id'\)/);
  assert.match(gate, /xp: Math\.max\(0, Number\(profileResult\.data\.points\) \|\| 0\)/);
  assert.match(gate, /streak: Math\.max\(0, Number\(profileResult\.data\.streak\) \|\| 0\)/);
});

test('a failed lookup hides the card instead of guessing', () => {
  assert.match(gate, /if \(!supabase\) return null;/);
  assert.match(gate, /if \(profileResult\.error \|\| progressResult\.error \|\| !profileResult\.data\) return null;/);
  assert.match(gate, /catch \(_\) \{\s*\n\s*return null;/);
});

test('badges are derived from the learner numbers', () => {
  assert.match(intro, /if \(stats\.lessons >= 1\) list\.push/);
  assert.match(intro, /if \(stats\.streak >= 7\) list\.push/);
  assert.doesNotMatch(intro, /ICONS\.map/);
});

test('the card still opens once per session when it is earned', () => {
  assert.match(intro, /sessionStorage\.getItem\('rewardsIntroShown'\)/);
  assert.match(intro, /sessionStorage\.setItem\('rewardsIntroShown', '1'\)/);
  assert.match(intro, /window\.openRewardsIntro = async/);
});

test('the homepage still loads the module exactly once', () => {
  const loads = homepage.match(/src="\.\/src\/rewardsIntro\.js"/g) || [];
  assert.equal(loads.length, 1);
});
