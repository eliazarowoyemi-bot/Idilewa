import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { roomMode, zoomRoomSupported } from '../src/zoomRoom.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1';
const WHATSAPP = 'Mozilla/5.0 (Linux; Android 14; SM-A536B Build/TP1A; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

test('a real browser runs the meeting, and a phone is not refused for being a phone', () => {
  // The Meeting SDK's Client View is the mobile view: Zoom supports it on
  // Android and iOS browsers, so only the two environments that genuinely
  // cannot run it are handed to the browser room.
  assert.equal(zoomRoomSupported({ userAgent: DESKTOP }).supported, true);
  assert.equal(zoomRoomSupported({ userAgent: ANDROID }).supported, true);
  assert.equal(zoomRoomSupported({ userAgent: IPHONE }).supported, true);

  const webview = zoomRoomSupported({ userAgent: WHATSAPP });
  assert.equal(webview.supported, false);
  assert.equal(webview.reason, 'webview');
  assert.match(webview.message, /Chrome or Safari/);

  const noRtc = zoomRoomSupported({ userAgent: DESKTOP, hasWebRTC: false });
  assert.equal(noRtc.supported, false);
  assert.equal(noRtc.reason, 'no-webrtc');
});

test('the room can be opened in the browser room on purpose', () => {
  assert.equal(roomMode('?room=r1&mode=browser'), 'browser');
  assert.equal(roomMode('?room=r1&mode=ZOOM'), 'zoom');
  assert.equal(roomMode('?room=r1'), '');
  assert.equal(roomMode(''), '');
});

test('a browser the meeting cannot run in falls back to the browser room, not an error card', async () => {
  const lessonRoom = await read('src/lessonRoom.js');
  assert.match(lessonRoom, /import \{ roomMode, zoomRoomSupported \} from '\.\/zoomRoom\.js'/);
  assert.match(lessonRoom, /zoomRoomSupported\(\{/, 'the browser is checked before the meeting is mounted');
  assert.match(lessonRoom, /startBrowserRoom\(support\.reason\)/, 'an unsupported browser still gets a room');
  assert.match(lessonRoom, /onUnavailable: \(\{ reason \}\) => \{/, 'the meeting can hand the lesson over');
  assert.match(lessonRoom, /startBrowserRoom\('chunk'\)/, 'a bundle that will not load still gets a room');
  assert.match(lessonRoom, /recoverStalePage\(\)/, 'a page left open across a deploy reloads once');
  assert.match(lessonRoom, /roomMode\(window\.location\.search\) !== 'browser'/);
  assert.match(lessonRoom, /lesson-room\?room=\$\{encodeURIComponent\(state\.roomId\)\}&mode=zoom/);

  // The browser room is the one with the browser's own camera and microphone.
  const start = lessonRoom.slice(lessonRoom.indexOf('async function startBrowserRoom'));
  assert.match(start, /requestMedia\(\['audio', 'video'\]\)/);

  // Every reason carries a sentence a parent can act on, never a bare code.
  for (const reason of ['webview', 'no-webrtc', 'sdk', 'session', 'chunk', 'chosen']) {
    assert.match(lessonRoom, new RegExp(`case '${reason}':`), `the ${reason} reason is explained`);
  }
  assert.match(lessonRoom, /Your camera and microphone work/);
});

test('the meeting hands over only for failures a retry cannot fix', async () => {
  const module = await read('src/zoomMeetingRoom.js');
  assert.match(module, /export async function mountZoomRoom\(\{ room = '', root: container, onUnavailable \} = \{\}\)/);
  assert.match(module, /if \(!error\.status && typeof onUnavailable === 'function'\)/, 'a network failure hands over');
  assert.match(module, /isSdkLoadFailure\(error\)/, 'a blocked SDK hands over');
  assert.match(module, /error\.status === 401/, 'a signed-out visitor is still asked to sign in');

  const sdkFailure = module.slice(module.indexOf('function isSdkLoadFailure'));
  assert.match(sdkFailure, /failed to fetch/);
  assert.match(sdkFailure, /importing a module/);
});

test('a child on a phone is never asked for a share it cannot start', async () => {
  const module = await read('src/zoomMeetingRoom.js');
  const request = module.slice(module.indexOf("if (event.kind === 'share-request')"), module.indexOf("if (event.kind === 'share-stop')"));
  assert.match(request, /const device = shareDeviceCheck\(\)/, 'the device is checked before the card is shown');
  assert.match(request, /reason: device\.reason/, 'the tutor is told why');

  const allow = module.slice(module.indexOf('function allowShareRequest'));
  assert.match(allow, /if \(!device\.allowed\) \{/, 'Allow cannot start a capture this device cannot make');
  assert.match(module, /copy\.deviceNotice/);
});

test('the tutor can walk to the browser room in one tap', async () => {
  const room = await read('src/zoomMeetingRoom.js');
  assert.match(room, /if \(id === 'browserRoom'\) \{/);
  assert.match(room, /mode=browser/);
});
