import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const recordings = read('src/server/lessonRecordings.js');
const push = read('src/server/familyTaskPush.js');
const educator = read('src/server/dashboardEducator.js');
const marketplace = read('src/server/tutorMarketplace.js');
const billing = read('src/server/billing.js');
const verification = read('src/server/tutorVerification.js');
const auth = read('src/server/authenticatedRequest.js');
const familyTasks = read('src/familyTasks.js');

test('recording listings sign every part in one call and load meetings in one query', () => {
  assert.match(recordings, /\.createSignedUrls\(paths, 3600\)/);
  assert.doesNotMatch(recordings, /\.createSignedUrl\(/);
  assert.match(recordings, /\.in\('id', ids\)/);
  assert.match(recordings, /mapWithConcurrency/);
});

test('expired push subscriptions are deleted in one statement', () => {
  assert.match(push, /\.delete\(\)\s*\.in\('id', \[\.\.\.expiredSubscriptionIds\]\)/);
  assert.doesNotMatch(push, /\.delete\(\)\s*\.eq\('id', subscription\.id\)/);
});

test('guardian classroom authorisations are written and confirmed in batches', () => {
  assert.match(educator, /requestGuardianMeetingAuthorisations/);
  assert.match(educator, /\.insert\(prepared\.map\(\(entry\) => entry\.row\)\)/);
  assert.match(
    educator,
    /\.update\(\{ guardian_notified_at: new Date\(\)\.toISOString\(\) \}\)\s*\.in\('id', notified\)/,
  );
  assert.doesNotMatch(educator, /for \(const entry of audience\)/);
  assert.doesNotMatch(educator, /requestGuardianMeetingAuthorisation\(admin, \{/);
});

test('the public marketplace reuses a short cache and is CDN-cacheable', () => {
  assert.match(marketplace, /cachedValue\('marketplace:tutors'/);
  assert.match(marketplace, /MARKETPLACE_CACHE_CONTROL/);
  assert.match(marketplace, /s-maxage=60/);
});

test('settings endpoints are cacheable unless they run a live diagnostic', () => {
  assert.match(billing, /cacheControl: diagnostic/);
  assert.match(billing, /s-maxage=300/);
  assert.match(verification, /s-maxage=300/);
});

test('the JSON responder keeps no-store as the default and accepts an override', () => {
  assert.match(auth, /\{ cacheControl = 'no-store' \} = \{\}/);
});

test('family task clicks paint the new state before the request resolves', () => {
  assert.match(familyTasks, /function applyTaskOptimism/);
  assert.match(familyTasks, /applyPending\(element/);
  assert.match(familyTasks, /restoreTask\(\)/);
  assert.match(familyTasks, /render\(\);\s*\n\s*try \{/);
});
