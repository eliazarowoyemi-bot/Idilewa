import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  joinErrorMessage,
  joinRoleLabel,
  leavingUrl,
  readRoomQuery,
  roomBadges,
  roomCapabilities,
  sessionEndpoint,
  zoomAssetUrls,
  zoomInitOptions,
  zoomJoinOptions,
} from '../src/zoomRoom.js';

const roomId = '6f1d6a3e-0e4e-4a4c-9d0e-3f3d6a5b7c11';

test('the meeting player is pinned and comes from Zoom over https', () => {
  const assets = zoomAssetUrls('6.10.5');
  assert.equal(assets.script, 'https://source.zoom.us/6.10.5/zoom-meeting-6.10.5.min.js');
  assert.equal(assets.stylesheet, 'https://source.zoom.us/6.10.5/ui/zoom-meetingsdk.css');
  assert.equal(assets.lib, 'https://source.zoom.us/6.10.5/lib');
  // A tampered version falls back to the pinned build rather than an arbitrary URL.
  assert.match(zoomAssetUrls('<script>').script, /6\.10\.5/);
  assert.match(zoomAssetUrls(undefined).script, /6\.10\.5/);
});

test('the room reads its lesson and observer token out of the address', () => {
  assert.deepEqual(readRoomQuery(`?room=${roomId}&watch=abc.def`), { room: roomId, watch: 'abc.def', left: false });
  assert.deepEqual(readRoomQuery(`?room=${roomId}&left=1`), { room: roomId, watch: '', left: true });
  assert.equal(sessionEndpoint(roomId), `/api/zoom/session?room=${roomId}`);
  assert.equal(sessionEndpoint(roomId, 'abc.def'), `/api/zoom/session?room=${roomId}&watch=abc.def`);
});

test('the tutor holds the centre of the room and the learner sits in the rail', () => {
  const session = { room: { isHost: true } };
  const options = zoomInitOptions({ session, leaveUrl: 'https://idilewa.com/lesson-room' });
  // Zoom's speaker view is the arrangement in the design: one wide stage in the
  // middle for whoever is teaching, and the other faces in a vertical rail.
  assert.equal(options.defaultView, 'speaker');
  assert.equal(options.theme, 'dark');
  assert.equal(options.showMeetingHeader, false, 'the Idilewa mark names the lesson instead');
  assert.equal(options.isSupportAV, true);
  assert.equal(options.disableRecord, false, 'the tutor records the lesson');
  assert.equal(options.disablePreview, false);
  assert.equal(options.leaveUrl, 'https://idilewa.com/lesson-room');
});

test('a learner joins the same room without the host controls', () => {
  const options = zoomInitOptions({ session: { room: { isHost: false } }, leaveUrl: 'https://idilewa.com/lesson-room' });
  assert.equal(options.disableRecord, true);
  assert.equal(options.defaultView, 'speaker');
  const learner = roomCapabilities({ isHost: false });
  assert.equal(learner.camera, true);
  assert.equal(learner.microphone, true);
  assert.equal(learner.record, false);
  assert.equal(learner.hostTools, false);
});

test('an observer watches and listens, and has no camera to open', () => {
  const capabilities = roomCapabilities({ observer: true });
  assert.equal(capabilities.camera, false);
  assert.equal(capabilities.microphone, false);
  assert.equal(capabilities.screenShare, false);
  assert.equal(capabilities.record, false);
  assert.equal(capabilities.participants, true, 'safeguarding can see who is in the room');
  assert.equal(capabilities.chat, true);

  const options = zoomInitOptions({ session: { room: { isHost: false } }, leaveUrl: 'x', observer: true });
  assert.equal(options.disablePreview, true, 'the preview would start a camera');
  assert.equal(options.videoDrag, false);
  assert.equal(options.disableRecord, true);
});

test('the join call carries the signature and never the host secret', () => {
  const join = zoomJoinOptions({
    meetingNumber: '81234567890',
    userName: 'Adé',
    userEmail: 'ade@example.com',
    password: 'p4ss',
    signature: 'header.payload.signature',
  });
  assert.deepEqual(join, {
    meetingNumber: '81234567890',
    userName: 'Adé',
    userEmail: 'ade@example.com',
    passWord: 'p4ss',
    signature: 'header.payload.signature',
  });
  const withoutEmail = zoomJoinOptions({ meetingNumber: '1', userName: 'Adé', signature: 's' });
  assert.equal('userEmail' in withoutEmail, false);
  assert.equal(withoutEmail.passWord, '');
});

test('the room says out loud that it is recording and who is watching', () => {
  const badges = roomBadges({ session: { autoRecord: true }, observer: true });
  assert.deepEqual(badges.map((badge) => badge.id), ['observer', 'recording']);
  assert.match(badges[0].label, /camera off/i);
  assert.match(badges[1].label, /safeguarding/i);
  assert.deepEqual(roomBadges({ session: { autoRecord: false } }), []);
  assert.match(joinRoleLabel({ isHost: true }), /tutor/i);
  assert.match(joinRoleLabel({ observer: true }), /monitoring/i);
});

test('a failure is explained in words a family can act on', () => {
  assert.match(joinErrorMessage({ errorCode: 3712 }), /expired/i);
  assert.match(joinErrorMessage({ errorCode: 3710 }), /not started/i);
  assert.match(joinErrorMessage({ reason: 'network timeout' }), /internet/i);
  assert.match(joinErrorMessage(null), /could not open/i);
  assert.equal(leavingUrl(roomId), `/lesson-room?room=${roomId}&left=1`);
});

test('the room stays inside idilewa.com from the link to the last tap', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  assert.match(module, /fetch\(sessionEndpoint\(/, 'the signature comes from the Idilewa API');
  assert.doesNotMatch(module, /zoom\.us\/(wc|s|j)\//, 'nothing sends the browser to a Zoom page');
  assert.match(module, /dataset\.zoomObserver = 'true'/, 'the observer flag reaches the page');
  assert.match(module, /ZoomMtg\.join\(/, 'the meeting is joined in this page');
  assert.match(module, /error\.status === 401/, 'a signed-out visitor is asked to sign in, not silently refused');
  assert.match(module, /ZoomMtg\.mute\(\{ mute: true \}\)/, 'an observer is muted on arrival');

  const lessonRoom = await readFile(new URL('../src/lessonRoom.js', import.meta.url), 'utf8');
  assert.match(lessonRoom, /state\.room\.zoom\?\.enabled/, 'the room hands over to the embedded meeting');
  assert.match(lessonRoom, /mountZoomRoom\(\{ room: state\.roomId/, 'and stays on the same page');

  const css = await readFile(new URL('../styles/zoomRoom.css', import.meta.url), 'utf8');
  assert.match(css, /data-zoom-observer="true"[\s\S]*footer-button-video/, 'the video control is hidden from an observer');
  assert.match(css, /prefers-reduced-motion/, 'the frame respects a reduced-motion preference');
  assert.match(css, /min-height: 48px/, 'the join control is a full tap target');
});
