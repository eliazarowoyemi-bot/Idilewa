import assert from 'node:assert/strict';
import test from 'node:test';

import {
  displayVideoTrack,
  shareCoverCopy,
  stopDisplayStream,
  watchDisplayCapture,
  watchingStream,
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
  assert.equal(watchingStream(devices), stream);

  // Chrome's own "Stop sharing" bar ends the track; our button stops it.
  stopDisplayStream(stream);
  assert.equal(track.stopped, true);
  assert.deepEqual(ended, [stream]);
  assert.equal(watchingStream(devices), null);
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
  assert.match(copy.hint, /hidden/i);
});
