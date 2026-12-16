import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const scratch = await readFile(new URL('../src/scratchReward.js', import.meta.url), 'utf8');
const homepage = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the daily reward is a pop-up, not an inline card', () => {
  assert.doesNotMatch(scratch, /id-scratch-entry/);
  assert.doesNotMatch(scratch, /Scratch now/);
  assert.doesNotMatch(scratch, /buildEntry|updateEntryState|entryEl/);
  assert.match(scratch, /async function openRewardForEligibleLearner\(\)/);
  assert.match(scratch, /void openRewardForEligibleLearner\(\);/);
});

test('the pop-up only opens for a learner who completed a lesson', () => {
  assert.match(scratch, /import \{ fetchLearnerRewardStats \} from '\.\/learnerRewardEligibility\.js';/);
  assert.match(scratch, /const stats = await fetchLearnerRewardStats\(\);\s*\n\s*if \(!stats\) return;/);
  assert.match(scratch, /lessonsForCoins = stats\.lessons;/);
});

test('the pop-up waits for the homepage splash and is never shown twice a day', () => {
  assert.match(scratch, /if \(readClaim\(\)\) return;/);
  assert.match(scratch, /await whenSplashFinished\(\);/);
  assert.match(scratch, /id-splash-lock/);
  assert.match(scratch, /saveClaim\(claimedCoins\)/);
});

test('coins come from real lessons, not from local storage progress', () => {
  assert.doesNotMatch(scratch, /completedStageCount/);
  assert.doesNotMatch(scratch, /idilewa-progress/);
  assert.match(scratch, /const bonus = Math\.min\(20, lessonsForCoins \* 2\);/);
});

test('the pop-up can always be dismissed', () => {
  assert.match(scratch, /data-scratch-close/);
  assert.match(scratch, /#idScratchDone'\)\.addEventListener\('click', closeOverlay\)/);
  assert.match(scratch, /event\.key === 'Escape'/);
  assert.match(scratch, /window\.openScratchReward/);
});

test('the homepage still loads the scratch module exactly once', () => {
  const loads = homepage.match(/src="\.\/src\/scratchReward\.js"/g) || [];
  assert.equal(loads.length, 1);
});
