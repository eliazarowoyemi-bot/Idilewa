import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canShareScreen,
  displayVideoTrack,
  isDisplayConstraints,
  shareCoverCopy,
  stopDisplayStream,
  watchDisplayCapture,
} from '../src/zoomScreenShare.js';

function fakeTrack() {
  const listeners = new Map();
  return {
    kind: 'video',
    stopped: false,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    stop() {
      this.stopped = true;
      for (const handler of listeners.get('ended') || []) handler();
    },
  };
}

function fakeStream(track = fakeTrack()) {
  return { track, getVideoTracks: () => [track], getTracks: () => [track] };
}

function fakeDevices(produce) {
  return {
    getDisplayMedia: async () => produce(),
  };
}

test('a capture tells the room it started and stopped, with no SDK event', async () => {
  const track = fakeTrack();
  const stream = fakeStream(track);
  const devices = fakeDevices(() => stream);
  const started = [];
  const ended = [];
  watchDisplayCapture(devices, {
    onStart: (s, t) => started.push([s, t]),
    onEnd: (s) => ended.push(s),
  });

  const shared = await devices.getDisplayMedia();
  assert.equal(shared, stream);
  assert.deepEqual(started, [[stream, track]]);

  // Chrome's own "Stop sharing" bar ends the track; our button stops it.
  stopDisplayStream(stream);
  assert.equal(track.stopped, true);
  assert.deepEqual(ended, [stream]);
});

test('cancelling the picker is reported so the hidden footer can step back', async () => {
  const failure = new Error('Permission denied');
  const devices = fakeDevices(() => {
    throw failure;
  });
  const cancelled = [];
  watchDisplayCapture(devices, { onCancel: (error) => cancelled.push(error) });

  await assert.rejects(() => devices.getDisplayMedia(), /Permission denied/);
  assert.deepEqual(cancelled, [failure]);
});

test('the capture watch is removed again and never stacks', () => {
  const original = async () => fakeStream();
  const devices = { getDisplayMedia: original };
  const release = watchDisplayCapture(devices, {});
  const again = watchDisplayCapture(devices, {});

  assert.equal(release, again, 'a second watch reuses the first one');
  assert.notEqual(devices.getDisplayMedia, original);
  release();
  assert.equal(devices.getDisplayMedia, original, 'the page is handed back untouched');
  release();
  assert.equal(devices.getDisplayMedia, original);
});

test('a stream without a video track leaves the room alone', async () => {
  const devices = fakeDevices(() => ({ getVideoTracks: () => [] }));
  const started = [];
  watchDisplayCapture(devices, { onStart: () => started.push(true) });

  await devices.getDisplayMedia();
  assert.deepEqual(started, []);
  assert.equal(displayVideoTrack(null), null);
  assert.equal(displayVideoTrack({}), null);
});

test('the cover says what it is doing and offers a way out', () => {
  const copy = shareCoverCopy();
  assert.match(copy.eyebrow, /sharing/i);
  assert.match(copy.title, /whole screen/i);
  // A tutor must know why the room vanished, and that everyone still sees them.
  assert.match(copy.body, /covered/i);
  assert.match(copy.body, /everyone still sees/i);
  assert.equal(copy.stop, 'Stop sharing');
  assert.equal(copy.show, 'Show the room anyway');
  // Sharing slides must not mean losing sight of the class.
  assert.match(copy.hint, /show the room/i);
});

test('the SDK also captures through getUserMedia, so that path is watched too', async () => {
  // Zoom's older builds ask getUserMedia for the desktop instead of calling
  // getDisplayMedia. A watch that only knew getDisplayMedia never saw the share
  // and the cover never came up, which is how the room ended up sharing itself.
  assert.equal(isDisplayConstraints({ video: { chromeMediaSource: 'desktop' } }), true);
  assert.equal(isDisplayConstraints({ video: { mandatory: { chromeMediaSource: 'desktop' } } }), true);
  assert.equal(isDisplayConstraints({ video: { displaySurface: 'window' } }), true);
  assert.equal(isDisplayConstraints({ video: { mediaSource: 'screen' } }), true);
  assert.equal(isDisplayConstraints({ video: true }), false, 'a camera is not a screen');
  assert.equal(isDisplayConstraints({ audio: true }), false);
  assert.equal(isDisplayConstraints(null), false);

  const track = fakeTrack();
  const stream = fakeStream(track);
  const devices = { getUserMedia: async () => stream };
  const started = [];
  watchDisplayCapture(devices, { onStart: () => started.push('display') });

  // The camera is not a share and must not cover the room.
  await devices.getUserMedia({ video: true });
  assert.deepEqual(started, []);
  await devices.getUserMedia({ video: { chromeMediaSource: 'desktop' } });
  assert.deepEqual(started, ['display'], 'the legacy desktop capture counts as a share');
});

test('a phone can watch a share but is never offered one it cannot start', () => {
  const devices = { getDisplayMedia: async () => fakeStream() };
  assert.equal(canShareScreen(devices, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120' }).allowed, true);

  const android = canShareScreen(devices, {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36',
  });
  assert.equal(android.allowed, false);
  assert.equal(android.reason, 'mobile');
  assert.match(android.message, /computer/i);

  const iphone = canShareScreen(devices, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604' });
  assert.equal(iphone.allowed, false);
  assert.equal(iphone.reason, 'mobile');

  const noApi = canShareScreen({}, { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' });
  assert.equal(noApi.allowed, false);
  assert.equal(noApi.reason, 'unsupported');
  assert.match(noApi.message, /Chrome, Edge, Firefox and Safari/);
});
