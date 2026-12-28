import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const shell = await readFile(new URL('../src/homeAppShell.js', import.meta.url), 'utf8');
const path = await readFile(new URL('../src/phase2LearningPath.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../styles/phase1-shell.css', import.meta.url), 'utf8');
const homepage = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

test('the homepage shell gates progress behind a signed-in learner', () => {
  assert.match(shell, /getCachedAuthUser/);
  assert.match(shell, /function signedInLearner\(\)/);
  assert.match(shell, /const LEARNER_ROLES = new Set\(\['child', 'adult'\]\)/);
  assert.match(shell, /appLearnerGate/);
  assert.match(shell, /Sign in to see your progress/);
  assert.match(shell, /if \(!signedInLearner\(\)\) return \{\};/);
  assert.match(shell, /learnerScopedKey\(STATS_KEY\)/);
  assert.match(shell, /app-learner-locked/);
});

test('voice lesson progress stays private until a learner signs in', () => {
  assert.match(app, /function signedInLearner\(\) \{/);
  assert.match(app, /\$\{learner \? `<section class="academy-progress-summary"/);
  assert.match(app, /if \(!signedInLearner\(\)\) \{\s*return `<div class="academy-reference-page academy-progress-page"/);
  assert.match(app, /Sign in to see your progress/);
});

test('guest and staff progress is hidden, including the nav and stats', () => {
  assert.match(styles, /\.app-learner-locked/);
  assert.match(styles, /data-app-nav="progress"/);
  assert.match(styles, /app-side-progress-card/);
  assert.match(styles, /app-learner-gate__card/);
});

test('progress and stats are stored per learner instead of one shared browser bucket', () => {
  assert.match(path, /function learnerScopedKey\(key\)/);
  assert.match(path, /learnerScopedKey\(PROGRESS_KEY\)/);
  assert.match(path, /learnerScopedKey\(SAVED_CARDS_KEY\)/);
  assert.match(homepage, /idilewa-progress'\+learnerScope/);
});
