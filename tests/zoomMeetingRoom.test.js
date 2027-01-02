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
  nativeControlSelectors,
  pressableControl,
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
  assert.match(lessonRoom, /mountZoomRoom\(\{\s*room: state\.roomId/, 'and stays on the same page');

  const css = await readFile(new URL('../styles/zoomRoom.css', import.meta.url), 'utf8');
  assert.match(css, /data-zoom-observer="true"[\s\S]*footer-button-video/, 'the video control is hidden from an observer');
  assert.match(css, /prefers-reduced-motion/, 'the frame respects a reduced-motion preference');
  assert.match(css, /min-height: 48px/, 'the join control is a full tap target');
});

test('a tutor can share the whole screen, a desktop or one window', () => {
  const options = zoomInitOptions({ session: { room: { isHost: true } }, leaveUrl: 'x' });
  // Pinning `sharingType` to the monitor narrowed the picker without stopping
  // the room from being captured, so a tutor who wanted to share one document
  // could not, and the tutor who shared the lesson window still looped. Every
  // surface stays available and the loop is closed by the cover instead.
  assert.equal('sharingType' in options, false, 'the picker is not narrowed to one surface');
  assert.equal(options.screenShare, true);
  assert.equal(options.isSupportSharing, true);

  const learner = zoomInitOptions({ session: { room: { isHost: false } }, leaveUrl: 'x' });
  assert.equal('sharingType' in learner, false, 'a learner presenting picks their own surface too');
});

test('the dock presses the share control this SDK build actually renders', () => {
  const share = nativeControlSelectors('share');
  const joined = share.join(' ');
  // Zoom 6.x renders share as the `sharing-entry-button-container` dropdown.
  assert.match(joined, /sharing-entry-button-container-dropdown/);
  assert.match(joined, /\[feature-type="share"\]/);
  // The dead selectors from the broken build must not come back: they matched
  // nothing, so pressing Share opened no menu and no share ever started.
  assert.doesNotMatch(joined, /footer-button-share/);
  assert.doesNotMatch(joined, /footer-button__share-container/);

  assert.deepEqual(nativeControlSelectors('nope'), []);
  assert.ok(nativeControlSelectors('video').length > 0, 'video and record keep working');
  assert.ok(nativeControlSelectors('record').length > 0);
});

test('an icon inside the share control is never mistaken for the control', () => {
  const asElement = (props) => ({
    className: '',
    matches: (selector) => (selector.includes('button') ? props.button === true : false),
    ...props,
  });
  // `footer-button__share-icon` is a decorative <i>: clicking it reported a
  // share that had not started.
  assert.equal(pressableControl(asElement({ className: 'footer-button__share-icon' })), false);
  assert.equal(pressableControl(asElement({ button: true })), true);
  assert.equal(pressableControl({ className: 'footer-button__button ax-outline', matches: () => false }), true);
  assert.equal(pressableControl(null), false);
  assert.equal(pressableControl({}), false);
});

test('a shared screen covers the room so it cannot show itself', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  assert.match(module, /watchDisplayCapture\(navigator\.mediaDevices/, 'the room watches the capture it starts');
  assert.match(module, /dataset\.zoomSharing = phase/, 'the cover follows the share state');
  // The SDK captures from its own frame, so a cover that waited for a capture
  // event never appeared and the tutor shared the lesson inside itself. The
  // guard is armed by the press, before the picker opens.
  const open = module.slice(module.indexOf('function openShareSheet'), module.indexOf('function closeShareSheet'));
  assert.match(open, /beginShareGuard\(\);/, 'the press arms the guard');
  assert.ok(open.indexOf('beginShareGuard()') < open.indexOf("pressNative('share')"),
    'the guard is watching before the browser picker can capture the room');
  // Zoom's own share menu is drawn in this page, so the cover must wait for the
  // capture: covering the press hid the menu and left the tutor unable to pick.
  assert.match(module, /if \(phase === 'active' \|\| phase === 'dismissed'\) \{/,
    'arming never raises the cover');
  assert.match(module, /dataset\.zoomShare = 'open'/, 'the native share menu is revealed to be picked');
  assert.match(module, /id-zoom-share-cover|SHARE_COVER_ID/, 'the cover exists as a page element');
  assert.match(module, /stopDisplayStream\(share\.stream\)/, 'leaving the page stops the capture');
  assert.match(module, /if \(dock\.sharing\) \{\s*stopSharing\(\)/, 'the dock button stops a live share');
  // A share the SDK owns is stopped through the SDK's own control.
  const stop = module.slice(module.indexOf('function stopSharing'), module.indexOf('function dismissShareCover'));
  assert.match(stop, /pressNative\('share'\)/, 'the SDK stop control ends the capture it started');

  const css = await readFile(new URL('../styles/zoomRoom.css', import.meta.url), 'utf8');
  assert.match(css, /body\[data-zoom-sharing="active"\] #id-zoom-share-cover\s*\{\s*display: grid/, 'the cover is shown while sharing');
  assert.match(css, /body\[data-zoom-sharing="dismissed"\] #id-zoom-share-pill\s*\{\s*display: inline-flex/, 'a dismissed cover leaves a stop pill behind');
  assert.match(css, /#id-zoom-share-cover \{[\s\S]*?z-index: 2147482999/, 'it sits over the meeting and under the dock');
  assert.match(css, /\.zrs__btn \{[\s\S]*?min-height: 48px/, 'the way out is a full tap target');

  const dock = await readFile(new URL('../styles/zoomControlDock.css', import.meta.url), 'utf8');
  // The share menu is drawn inside the footer the dock paints out, so the footer
  // must come back while a source is being chosen.
  assert.match(dock, /body\[data-zoom-dock="on"\]\[data-zoom-share="open"\] #zmmtg-root \[class\*="footer-button"\]\s*\{\s*opacity: 1/, 'the share menu is visible');
});

test('a tutor command is checked by the server before a child hears it', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  assert.match(module, /import \{ sendHostControl \} from '\.\/zoomControlClient\.js'/, 'host actions go through the guarded client');
  assert.match(module, /if \(dock\.role !== 'host'\) return false;/, 'a child cannot send a host action at all');
  assert.match(module, /result\.reason === 'not-host'/, 'a refused call is reported, never retried as if it worked');
  assert.match(module, /channel\?\.send\(kind, payload\) !== false/, 'the room channel is only the fallback');

  // Every host-only kind is gated on the tutor's name before it can move a button.
  for (const kind of ['permissions', 'mute-all', 'share-request', 'share-stop', 'mute-child', 'video-child', 'remove-child', 'end-all']) {
    assert.ok(
      module.includes(`event.kind === '${kind}'`) && module.includes('fromTutor(event)'),
      `${kind} is checked against the tutor`,
    );
  }
  assert.match(module, /if \(!fromTutor\(event\)\) return;/, 'the gate returns before any state changes');
});

test('the share request runs the six steps of the lesson flow', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  // 1. The tutor asks.
  assert.match(module, /void sendControl\('share-request', \{ target: dock\.childName \}\)/, 'the tutor asks for the child screen');
  // 3. Allow is synchronous, because the capture picker needs the click.
  const allow = module.slice(module.indexOf('function allowShareRequest()'), module.indexOf('function declineShareRequest()'));
  assert.match(allow, /openShareSheet\(\)/, 'allowing opens the picker in the same gesture');
  assert.equal(/await /.test(allow), false, 'nothing waits between the tap and the picker');
  // 4. A decline is reported.
  assert.match(module, /channel\?\.send\('share-response', \{ allowed: false \}\)/);
  // 5. The tutor can stop it, and the child applies the stop.
  assert.match(module, /void sendControl\('share-stop', \{\}\)/, 'the tutor stops the child share');
  assert.match(module, /if \(dock\.sharing\) stopSharing\(\);/, 'the child stops the capture when told');
  // 6. The child reports start and stop so the tutor sees the truth.
  assert.match(module, /channel\?\.send\('share-response', \{ allowed: true, sharing: true \}\)/, 'a started share is announced');
  assert.match(module, /channel\?\.send\('share-response', \{ allowed: true, sharing: false \}\)/, 'a stopped share is announced');
});

test('the child is branded and the end card closes the lesson', async () => {
  const module = await readFile(new URL('../src/zoomMeetingRoom.js', import.meta.url), 'utf8');
  assert.match(module, /dock\.role === 'learner' \? childRoomLabel\(roomUser\)/, 'a child joins as their name and the platform');
  assert.match(module, /Class ended — great job!/, 'the peak-end card names the ending');
  assert.match(module, /function renderEnded\(\{ reason = 'left' \} = \{\}\)/, 'one ending, three reasons');
  assert.match(module, /reason === 'removed' \? 'Your part of this lesson is finished'/, 'a removed child is told plainly');
  assert.match(module, /function endForAll\(\)[\s\S]{0,200}sendControl\('end-all'/, 'a tutor end closes the room for everyone');
  assert.match(module, /case 'end':\s*if \(dock\.role === 'host'\) \{\s*endForAll\(\);/, 'a child leaving leaves only themselves');

  const css = await readFile(new URL('../styles/zoomRoom.css', import.meta.url), 'utf8');
  assert.match(css, /\.zoom-end \{[\s\S]*?border-radius: 24px/, 'the end card is a finished surface');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.zoom-end \{\s*animation: none;/, 'the celebration respects a reduced-motion setting');
});
