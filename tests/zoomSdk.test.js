import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

import {
  ZOOM_ROLE,
  buildZoomMeetingSignature,
  isZoomSdkConfigured,
  readZoomSdkCredentials,
  verifyZoomMeetingSignature,
  zoomAutoRecording,
  zoomMeetingNumber,
  zoomSdkVersion,
  zoomSignatureRole,
} from '../src/server/zoomSdk.js';
import { createZoomMeeting } from '../src/server/zoom.js';

const credentials = { sdkKey: 'test-meeting-sdk-key', sdkSecret: 'test-meeting-sdk-secret' };
const meeting = '81234567890';

function decode(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

test('the SDK key is read from its own variables, never from the OAuth client', () => {
  assert.deepEqual(readZoomSdkCredentials({ ZOOM_MEETING_SDK_KEY: 'k', ZOOM_MEETING_SDK_SECRET: 's' }), { sdkKey: 'k', sdkSecret: 's' });
  assert.deepEqual(readZoomSdkCredentials({ ZOOM_SDK_KEY: 'k2', ZOOM_SDK_SECRET: 's2' }), { sdkKey: 'k2', sdkSecret: 's2' });
  // The Server-to-Server OAuth client creates meetings; it cannot sign a join.
  assert.equal(readZoomSdkCredentials({ ZOOM_CLIENT_ID: 'id', ZOOM_CLIENT_SECRET: 'secret' }), null);
  assert.equal(isZoomSdkConfigured({ ZOOM_MEETING_SDK_KEY: 'k' }), false);
  assert.equal(isZoomSdkConfigured({ ZOOM_MEETING_SDK_KEY: 'k', ZOOM_MEETING_SDK_SECRET: 's' }), true);
});

test('a meeting signature is a real HS256 JWT for one meeting and one role', () => {
  const token = buildZoomMeetingSignature({ ...credentials, meetingNumber: meeting, role: ZOOM_ROLE.host, now: 1_800_000_000_000 });
  const parts = token.split('.');
  assert.equal(parts.length, 3);
  assert.deepEqual(decode(parts[0]), { alg: 'HS256', typ: 'JWT' });

  const payload = decode(parts[1]);
  assert.equal(payload.appKey, credentials.sdkKey);
  assert.equal(payload.sdkKey, credentials.sdkKey);
  assert.equal(payload.mn, meeting);
  assert.equal(payload.role, 1);
  assert.ok(payload.exp > payload.iat, 'the signature expires after it was issued');
  assert.equal(payload.exp - payload.iat, 2 * 60 * 60);

  const expected = createHmac('sha256', credentials.sdkSecret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  assert.equal(parts[2], expected, 'the secret signs the token');
});

test('a signature names the role, so a learner cannot mint a host token', () => {
  const host = verifyZoomMeetingSignature(buildZoomMeetingSignature({ ...credentials, meetingNumber: meeting, role: zoomSignatureRole({ isHost: true }) }), credentials.sdkSecret);
  const learner = verifyZoomMeetingSignature(buildZoomMeetingSignature({ ...credentials, meetingNumber: meeting, role: zoomSignatureRole({ isHost: false }) }), credentials.sdkSecret);
  assert.equal(host.role, 1);
  assert.equal(learner.role, 0);
});

test('a tampered or foreign signature never verifies', () => {
  const token = buildZoomMeetingSignature({ ...credentials, meetingNumber: meeting });
  const [, payload, signature] = token.split('.');
  const forgedPayload = Buffer.from(JSON.stringify({ ...decode(payload), role: 1 })).toString('base64url');
  assert.equal(verifyZoomMeetingSignature(`${token.split('.')[0]}.${forgedPayload}.${signature}`, credentials.sdkSecret), null);
  assert.equal(verifyZoomMeetingSignature(token, 'another-secret'), null);
  assert.equal(verifyZoomMeetingSignature('not-a-jwt', credentials.sdkSecret), null);
  assert.equal(verifyZoomMeetingSignature(token, ''), null);
});

test('the meeting number is digits only and the signer refuses a bad one', () => {
  assert.equal(zoomMeetingNumber('812 3456 7890'), '81234567890');
  assert.equal(zoomMeetingNumber('812-345-6789'), '8123456789');
  assert.equal(zoomMeetingNumber('12345'), '');
  assert.equal(zoomMeetingNumber(null), '');
  assert.throws(() => buildZoomMeetingSignature({ ...credentials, meetingNumber: '123' }), /meeting number/);
  assert.throws(() => buildZoomMeetingSignature({ sdkKey: '', sdkSecret: 's', meetingNumber: meeting }), /credentials/);
  assert.throws(() => buildZoomMeetingSignature({ ...credentials, meetingNumber: meeting, role: 2 }), /role/);
});

test('a lesson records itself in the cloud unless the account opts out', () => {
  assert.equal(zoomAutoRecording({}), 'cloud');
  assert.equal(zoomAutoRecording({ ZOOM_AUTO_RECORDING: 'cloud' }), 'cloud');
  assert.equal(zoomAutoRecording({ ZOOM_AUTO_RECORDING: 'NONE' }), 'none');
  assert.equal(zoomAutoRecording({ ZOOM_AUTO_RECORDING: 'local' }), 'cloud');
});

test('the SDK version is pinned and an invalid value falls back', () => {
  assert.equal(zoomSdkVersion({}), '6.10.5');
  assert.equal(zoomSdkVersion({ ZOOM_MEETING_SDK_VERSION: '6.9.0' }), '6.9.0');
  assert.equal(zoomSdkVersion({ ZOOM_MEETING_SDK_VERSION: '<script>' }), '6.10.5');
});

test('the meeting Zoom creates records automatically and needs no waiting room', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/server/zoom.js', import.meta.url), 'utf8');
  assert.match(source, /auto_recording: zoomAutoRecording\(\)/, 'recording starts with the meeting');
  assert.doesNotMatch(source, /auto_recording: 'none'/, 'the old "never record" setting is gone');
  assert.match(source, /waiting_room: false/, 'the tutor, the child and the observer join without an admit step');
  assert.equal(typeof createZoomMeeting, 'function');
});
