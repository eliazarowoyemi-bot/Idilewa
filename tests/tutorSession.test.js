import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  createSessionExpiredError,
  hasVerifiedMfaFactor,
  isSessionExpiredError,
  isSessionGoneError,
} from '../src/tutorSession.js';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const clientSource = await readFile(new URL('../src/supabaseClient.js', import.meta.url), 'utf8');

test('an ended tutor session is reported with a dedicated, detectable error', () => {
  const error = createSessionExpiredError(new Error('refresh token not found'));
  assert.equal(error.code, 'idilewa-session-expired');
  assert.equal(isSessionExpiredError(error), true);
  assert.equal(isSessionExpiredError(new Error('Something else')), false);
});

test('only a truly ended sign-in clears the cached tutor profile', () => {
  assert.equal(isSessionGoneError(null), true);
  assert.equal(isSessionGoneError({ status: 400 }), true);
  assert.equal(isSessionGoneError({ status: 401 }), true);
  assert.equal(isSessionGoneError({ message: 'Invalid Refresh Token: Refresh Token Not Found' }), true);
  assert.equal(isSessionGoneError({ message: 'Auth session missing!' }), true);
  assert.equal(isSessionGoneError({ status: 503, message: 'Service unavailable' }), false);
  assert.equal(isSessionGoneError({ status: 0, message: 'Failed to fetch' }), false);
});

test('two-step verification is only demanded when a verified factor exists', () => {
  assert.equal(hasVerifiedMfaFactor(null), false);
  assert.equal(hasVerifiedMfaFactor({ totp: [] }), false);
  assert.equal(hasVerifiedMfaFactor({ all: [{ status: 'unverified' }] }), false);
  assert.equal(hasVerifiedMfaFactor({ all: [{ status: 'verified' }] }), true);
  assert.equal(hasVerifiedMfaFactor({ totp: [{ status: 'verified' }] }), true);
});

test('the access token refreshes before a tutor is asked to sign in again', () => {
  assert.match(clientSource, /export async function getSessionAccessToken\(\)[\s\S]*?refreshSession\(\)[\s\S]*?createSessionExpiredError/);
  assert.match(clientSource, /if \(isSessionGoneError\(refreshError\)\) clearStaleAuthUser\(\)/);
  assert.doesNotMatch(clientSource, /Sign in again to open this dashboard/);
});

test('the browser applies the same MFA rule as the server', () => {
  assert.match(clientSource, /await client\.auth\.mfa\.listFactors\(\)/);
  assert.match(clientSource, /hasVerifiedMfaFactor\(data\)/);
  assert.match(clientSource, /if \(!hasVerifiedFactor\) return true/);
});

test('an expired token is refreshed once and the tutor request retries', () => {
  assert.match(clientSource, /async function fetchWithSession\(url, init = \{\}\)/);
  assert.match(clientSource, /if \(response\.status !== 401\) return response/);
  assert.match(clientSource, /const \{ data \} = await client\.auth\.refreshSession\(\)[\s\S]*?response = await send\(data\.session\.access_token\)/);
  assert.match(clientSource, /export async function createEducatorZoomMeeting[\s\S]*?fetchWithSession\('\/api\/dashboard\/educator'/);
  assert.match(clientSource, /export async function decideEducatorTeachingRequest[\s\S]*?fetchWithSession\('\/api\/dashboard\/educator'/);
});

test('tutor pages stay behind the sign-in gate and the Zoom actions recover a dead session', () => {
  assert.match(appSource, /if \(!isTutorAccount\(\)\) return renderTutorAccessGate\(page\)/);
  assert.match(appSource, /async function promptTutorSignIn\(message\)[\s\S]*?openAuthDialog\(\{ role: 'tutor', mode: 'signin' \}\)/);
  assert.match(appSource, /case 'create-zoom-meeting': \{\s*openZoomLessonDialog\(\);/);
  assert.match(appSource, /async function handleTutorZoomLessonSubmit[\s\S]*?isSessionExpiredError\(error\)[\s\S]*?promptTutorSignIn\('Your session ended\. Sign in again to create your Zoom meeting\.'\)/);
  assert.match(appSource, /case 'accept-teaching-request':[\s\S]*?isSessionExpiredError\(error\)[\s\S]*?promptTutorSignIn\('Your session ended\. Sign in again to accept this request\.'\)/);
  assert.match(appSource, /data-zoom-start/);
  assert.match(appSource, /const zoomStartLink = event\.target\.closest\('\[data-zoom-start\]'\)[\s\S]*?closeModal\(\)/);
});

test('a family account never sees tutor tools', () => {
  assert.match(appSource, /if \(user && !isTutorAccount\(\)\) \{/);
  assert.match(appSource, /This Is A Family Account\./);
  assert.match(appSource, /Parent And Tutor Accounts Use Separate Sign-In Details\./);
  assert.match(appSource, /href="\/parents\.html#\/parent-dashboard"/);
});

test('Start opens the lesson inside idilewa.com, and the Zoom host page is only a fallback', () => {
  assert.match(appSource, /data-zoom-room-url/);
  assert.match(appSource, /data-zoom-start-url/);
  // The tutor lands in the embedded room in this tab: no second window, no trip
  // to zoom.us while the lesson is meant to be happening here.
  assert.match(appSource, /const roomUrl = zoomStartLink\.dataset\.zoomRoomUrl[\s\S]*?window\.location\.assign\(roomUrl\)/);
  assert.doesNotMatch(appSource, /window\.location\.assign\(zoomUrl\)/);
  assert.match(appSource, /Start the lesson here/, 'the button says where it takes the tutor');
});
