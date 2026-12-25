import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attachTrack, cameraOrder, captureDevice, ensureTracks, mediaConstraints, mostUsefulError, releaseTracks, trackOf, videoInputs,
} from '../src/lessonMedia.js';

class FakeTrack {
  constructor(kind) {
    this.kind = kind;
    this.readyState = 'live';
    this.enabled = true;
    this.stopped = false;
  }

  stop() {
    this.stopped = true;
    this.readyState = 'ended';
  }
}

class FakeStream {
  constructor(tracks = []) {
    this.tracks = [...tracks];
  }

  getTracks() { return [...this.tracks]; }

  getVideoTracks() { return this.tracks.filter((track) => track.kind === 'video'); }

  getAudioTracks() { return this.tracks.filter((track) => track.kind === 'audio'); }

  addTrack(track) { this.tracks.push(track); }

  removeTrack(track) { this.tracks = this.tracks.filter((item) => item !== track); }
}

function denial() {
  const error = new Error('Permission denied');
  error.name = 'NotAllowedError';
  return error;
}

/** A browser that answers each kind of request the way the test says it should. */
function fakeBrowser({ video = 'allow', audio = 'allow' } = {}) {
  const calls = [];
  const getUserMedia = async (constraints) => {
    calls.push(constraints);
    const kind = constraints.video ? 'video' : 'audio';
    const answer = kind === 'video' ? video : audio;
    if (answer === 'deny') throw denial();
    if (answer === 'busy') {
      const error = new Error('Device busy');
      error.name = 'NotReadableError';
      throw error;
    }
    return new FakeStream([new FakeTrack(kind)]);
  };
  return { calls, getUserMedia };
}

test('each device is asked for on its own, so one refusal cannot hide the other', async () => {
  const browser = fakeBrowser({ video: 'deny', audio: 'allow' });
  const result = await ensureTracks({
    want: ['audio', 'video'],
    getUserMedia: browser.getUserMedia,
    createStream: () => new FakeStream(),
  });

  // The camera may be asked for more than once while it looks for a lens that
  // answers, but the microphone is always its own request and always survives.
  const kinds = browser.calls.map((call) => (call.video ? 'video' : 'audio'));
  assert.deepEqual(kinds.filter((kind) => kind === 'audio'), ['audio']);
  assert.ok(kinds.includes('video'), 'the camera is still asked for');
  assert.ok(result.added.audio, 'the microphone still works when the camera is refused');
  assert.equal(result.added.video, undefined);
  assert.ok(result.errors.length >= 1);
  assert.equal(mostUsefulError(result.errors).name, 'NotAllowedError');
  assert.ok(result.stream, 'the room keeps a stream to hold the microphone');
  assert.equal(result.stream.getAudioTracks().length, 1);
});

test('a device that was off or failed can be asked for again in the middle of a lesson', async () => {
  // The lesson joined with a microphone only, because the camera was busy.
  const audioOnly = new FakeStream([new FakeTrack('audio')]);
  const busy = fakeBrowser({ video: 'busy' });
  const first = await ensureTracks({
    stream: audioOnly,
    want: ['video'],
    getUserMedia: busy.getUserMedia,
    createStream: () => new FakeStream(),
  });
  assert.equal(first.errors[0].name, 'NotReadableError');
  assert.equal(trackOf(first.stream, 'video'), null);
  assert.equal(first.stream.getVideoTracks().length, 0);

  const recovered = fakeBrowser({ video: 'allow' });
  const second = await ensureTracks({
    stream: first.stream,
    want: ['video'],
    getUserMedia: recovered.getUserMedia,
    createStream: () => new FakeStream(),
  });

  assert.ok(second.added.video, 'the second attempt brings the camera up');
  assert.equal(second.errors.length, 0);
  assert.equal(second.stream, audioOnly, 'the same stream object, so a playing video keeps playing');
  assert.equal(second.stream.getAudioTracks().length, 1, 'the microphone that was already on is untouched');
  assert.equal(second.stream.getVideoTracks().length, 1);
});

test('only the missing device is requested', async () => {
  const stream = new FakeStream([new FakeTrack('audio')]);
  const browser = fakeBrowser();
  const result = await ensureTracks({
    stream,
    want: ['audio', 'video'],
    getUserMedia: browser.getUserMedia,
    createStream: () => new FakeStream(),
  });

  assert.equal(browser.calls.length, 1);
  assert.ok(browser.calls[0].video, 'the microphone was already live, so only the camera is asked for');
  assert.equal(result.added.audio, undefined);
  assert.ok(result.added.video);
  assert.equal(result.stream.getAudioTracks().length, 1);
  assert.equal(result.stream.getVideoTracks().length, 1);
});

test('a track the browser has ended counts as missing', async () => {
  const dead = new FakeTrack('video');
  dead.stop();
  const stream = new FakeStream([dead]);
  assert.equal(trackOf(stream, 'video'), null);

  const browser = fakeBrowser();
  const result = await ensureTracks({
    stream,
    want: ['video'],
    getUserMedia: browser.getUserMedia,
    createStream: () => new FakeStream(),
  });
  assert.ok(result.added.video, 'a camera that stopped is asked for again');
  assert.equal(trackOf(result.stream, 'video').readyState, 'live');
});

test('a browser with no camera support reports it instead of throwing', async () => {
  const result = await ensureTracks({ want: ['video', 'audio'], getUserMedia: null, createStream: () => new FakeStream() });
  assert.equal(result.stream, null);
  assert.equal(result.errors.length, 2);
  assert.equal(result.errors[0].name, 'NotSupportedError');
});

test('nothing is requested when the person keeps both devices off', async () => {
  const browser = fakeBrowser();
  const result = await ensureTracks({ want: [], getUserMedia: browser.getUserMedia, createStream: () => new FakeStream() });
  assert.equal(browser.calls.length, 0);
  assert.equal(result.stream, null);
});

test('attaching the same track twice never duplicates it', () => {
  const stream = new FakeStream();
  const track = new FakeTrack('video');
  attachTrack(stream, track);
  attachTrack(stream, track);
  assert.equal(stream.getVideoTracks().length, 1);
  assert.equal(attachTrack(stream, null), stream);
});

test('leaving stops every track the room was holding', () => {
  const audio = new FakeTrack('audio');
  const video = new FakeTrack('video');
  const stream = new FakeStream([audio, video]);
  releaseTracks(stream);
  assert.equal(audio.stopped, true);
  assert.equal(video.stopped, true);
  assert.doesNotThrow(() => releaseTracks(null));
});

test('the constraints ask for a front camera and clean speech', () => {
  assert.equal(mediaConstraints('video').audio, false);
  assert.equal(mediaConstraints('video').video.facingMode, 'user');
  assert.equal(mediaConstraints('audio').video, false);
  assert.equal(mediaConstraints('audio').audio.echoCancellation, true);
  assert.equal(mediaConstraints('audio').audio.noiseSuppression, true);
});

test('a capture that never answers becomes a reported timeout, not a stuck room', async () => {
  const hanging = new Promise(() => {});
  const { errors, added } = await ensureTracks({
    want: ['video'],
    getUserMedia: () => hanging,
    timeoutMs: 10,
  });

  assert.deepEqual(added, {});
  assert.ok(errors.length >= 1);
  assert.equal(errors.every((error) => error.name === 'TimeoutError'), true);
});

test('a device that answers with no live track is an error, not a silent nothing', async () => {
  const dead = new FakeTrack('video');
  dead.readyState = 'ended';
  const captured = new FakeStream([dead]);
  const { errors, added, stream } = await ensureTracks({
    want: ['video'],
    getUserMedia: () => Promise.resolve(captured),
  });

  assert.deepEqual(added, {});
  assert.equal(stream, null);
  assert.ok(errors.length >= 1);
  assert.equal(errors.every((error) => error.name === 'NoLiveTrackError'), true);
  assert.equal(dead.stopped, true);
});

test('a webcam that refuses the facing hint is asked again without it', async () => {
  const asked = [];
  const captured = new FakeStream([new FakeTrack('video')]);
  const { added, errors } = await ensureTracks({
    want: ['video'],
    createStream: () => new FakeStream(),
    getUserMedia: (constraints) => {
      asked.push(constraints);
      if (asked.length === 1) {
        const refused = new Error('facingMode is not supported');
        refused.name = 'OverconstrainedError';
        return Promise.reject(refused);
      }
      return Promise.resolve(captured);
    },
  });

  assert.ok(added.video, 'the camera works after the plain retry');
  assert.equal(asked.length, 2);
  assert.equal(asked[0].video.facingMode, 'user');
  assert.deepEqual(asked[1], { video: true, audio: false });
});


const CAMERAS = [
  { kind: 'videoinput', deviceId: 'ir-camera', label: 'Windows Hello Camera' },
  { kind: 'videoinput', deviceId: 'usb-camera', label: 'HD Webcam' },
  { kind: 'audioinput', deviceId: 'mic', label: 'Microphone' },
];

test('the camera list is de-duplicated and keeps the chosen camera first', () => {
  assert.deepEqual(videoInputs(CAMERAS).map((camera) => camera.deviceId), ['ir-camera', 'usb-camera']);
  assert.deepEqual(videoInputs([...CAMERAS, CAMERAS[0]]).map((camera) => camera.deviceId), ['ir-camera', 'usb-camera']);
  assert.deepEqual(cameraOrder(CAMERAS, 'usb-camera'), ['usb-camera', 'ir-camera']);
  assert.deepEqual(cameraOrder(CAMERAS), ['ir-camera', 'usb-camera']);
  assert.deepEqual(cameraOrder([], ''), []);
});

test('a chosen camera is asked for by id, without a facing hint that could undo it', () => {
  const constraints = mediaConstraints('video', 'usb-camera');
  assert.deepEqual(constraints.video.deviceId, { exact: 'usb-camera' });
  assert.equal('facingMode' in constraints.video, false);
  assert.equal(mediaConstraints('video').video.facingMode, 'user');
});

test('a dead first camera does not cost the tutor the second one', async () => {
  const asked = [];
  const dead = new FakeTrack('video');
  dead.readyState = 'ended';
  const result = await captureDevice({
    kind: 'video',
    devices: CAMERAS,
    getUserMedia: (constraints) => {
      asked.push(constraints);
      // The infrared camera answers, then dies. The USB camera works.
      if (constraints.video?.deviceId?.exact === 'usb-camera') {
        return Promise.resolve(new FakeStream([new FakeTrack('video')]));
      }
      return Promise.resolve(new FakeStream([dead]));
    },
  });

  assert.ok(result.track, 'a working camera is found after a dead one');
  assert.deepEqual(asked.at(-1).video.deviceId, { exact: 'usb-camera' });
  assert.equal(result.errors.length >= 1, true);
});

test('the message names the most actionable failure, not the last one tried', () => {
  const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
  const missing = Object.assign(new Error('missing'), { name: 'NotFoundError' });
  const dead = Object.assign(new Error('dead'), { name: 'NoLiveTrackError' });
  assert.equal(mostUsefulError([dead, missing, denied]).name, 'NotAllowedError');
  assert.equal(mostUsefulError([dead, missing]).name, 'NoLiveTrackError');
  assert.equal(mostUsefulError([missing]).name, 'NotFoundError');
  assert.equal(mostUsefulError([]), null);
});
