/**
 * Camera and microphone handling for the lesson room.
 *
 * A phone can refuse the camera and still allow the microphone, a laptop can
 * have the camera held by another app, and a track can die mid-lesson when the
 * device is unplugged or the screen locks. Asking for both devices in one call
 * hides all three cases behind a single failure, so each device is asked for on
 * its own and can be asked for again later, in place, without rebuilding the
 * call.
 */

const KINDS = ['audio', 'video'];

/**
 * A capture request that never settles is worse than a refusal: it leaves the
 * room in "starting your camera…" for the rest of the lesson and every media
 * button silently does nothing. Every request gets a deadline.
 */
const DEFAULT_TIMEOUT_MS = 12000;

// A plain request is the last resort before walking the camera list: some
// machines refuse every hint and still open the default lens.
const PLAIN_VIDEO = { video: true, audio: false };

function withTimeout(promise, ms, kind) {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error(`The ${kind} took too long to answer.`);
      error.name = 'TimeoutError';
      reject(error);
    }, ms);
    timer?.unref?.();
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

const AUDIO_TUNING = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

export function mediaConstraints(kind, deviceId = '') {
  const exact = typeof deviceId === 'string' && deviceId.trim();
  if (kind === 'video') {
    // A chosen camera and a facing hint fight each other: the hint can pull the
    // browser back to the wrong lens, which is how a picked webcam stops working.
    const video = exact
      ? { deviceId: { exact: exact.trim() }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
    return { video, audio: false };
  }
  const audio = exact ? { deviceId: { exact: exact.trim() }, ...AUDIO_TUNING } : { ...AUDIO_TUNING };
  return { video: false, audio };
}

/** Every camera the browser will admit to having, in a stable order. */
export function videoInputs(devices = []) {
  return (Array.isArray(devices) ? devices : [])
    .filter((device) => device?.kind === 'videoinput' && device.deviceId)
    .filter((device, index, list) => list.findIndex((item) => item.deviceId === device.deviceId) === index);
}

/**
 * The cameras to try, the chosen one first. A laptop often exposes a virtual or
 * infrared camera that answers but sends nothing, so a failure on one is not a
 * failure of the device: the next one very often works.
 */
export function cameraOrder(devices = [], preferredId = '') {
  const ids = videoInputs(devices).map((device) => device.deviceId);
  const preferred = typeof preferredId === 'string' ? preferredId.trim() : '';
  if (!preferred) return ids;
  return [preferred, ...ids.filter((id) => id !== preferred)];
}

const ERROR_PRIORITY = [
  'NotAllowedError', 'SecurityError',
  'NotReadableError', 'TrackStartError',
  'NoLiveTrackError',
  'TimeoutError',
  'NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError',
];

/** The most actionable failure, not just the last one tried. */
export function mostUsefulError(errors = []) {
  for (const name of ERROR_PRIORITY) {
    const found = errors.find((error) => error?.name === name);
    if (found) return found;
  }
  return errors[0] || null;
}

function deadTrackError(kind) {
  const dead = new Error(`The ${kind} gave no live track.`);
  dead.name = 'NoLiveTrackError';
  return dead;
}

/**
 * Asks for one device, trying every camera the machine has before giving up.
 * The order is: the camera the family picked, the default camera, a plain
 * request, then each other camera by id.
 */
export async function captureDevice({
  kind,
  getUserMedia,
  deviceId = '',
  devices = [],
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxCameras = 4,
} = {}) {
  const attempts = [];
  if (kind === 'video') {
    if (deviceId) attempts.push(mediaConstraints('video', deviceId));
    attempts.push(mediaConstraints('video'));
    attempts.push(PLAIN_VIDEO);
    for (const id of cameraOrder(devices, deviceId).slice(0, maxCameras)) {
      attempts.push({ video: { deviceId: { exact: id } }, audio: false });
    }
  } else {
    if (deviceId) attempts.push(mediaConstraints('audio', deviceId));
    attempts.push(mediaConstraints('audio'));
    attempts.push({ video: false, audio: true });
  }

  const errors = [];
  let last;
  for (const constraints of attempts) {
    try {
      const captured = await withTimeout(getUserMedia(constraints), timeoutMs, kind);
      const track = trackOf(captured, kind);
      if (track) return { captured, track, errors };
      errors.push(deadTrackError(kind));
      last = captured;
      captured?.getTracks?.().forEach((item) => { try { item.stop(); } catch (_) { /* already gone */ } });
    } catch (error) {
      errors.push(error);
    }
  }
  return { captured: last || null, track: null, errors };
}

/** A live track of that kind, or null. A track the browser has ended is gone. */
export function trackOf(stream, kind) {
  if (!stream || !KINDS.includes(kind)) return null;
  const tracks = kind === 'video' ? stream.getVideoTracks?.() : stream.getAudioTracks?.();
  if (!Array.isArray(tracks)) return null;
  return tracks.find((track) => track.readyState !== 'ended') || null;
}

/**
 * Puts a freshly captured track into the stream the call already uses. The
 * stream object never changes, so every video element already playing it picks
 * the new track up without a reload. A dead track of the same kind is dropped
 * first, so the stream never holds two cameras at once.
 */
export function attachTrack(stream, track) {
  if (!stream || !track) return stream;
  const existing = stream.getTracks?.() || [];
  for (const stale of existing) {
    if (stale.kind === track.kind && stale.readyState === 'ended') stream.removeTrack?.(stale);
  }
  if (!(stream.getTracks?.() || []).includes(track)) stream.addTrack(track);
  return stream;
}

function defaultCreateStream() {
  return typeof MediaStream === 'function' ? new MediaStream() : null;
}

/**
 * Captures whichever of `want` is still missing.
 *
 * Returns the stream to keep, the tracks that were just added, and every error
 * the browser raised. It never throws: one refused device must not stop the
 * other one from working.
 */
export async function ensureTracks({
  stream = null,
  want = [],
  getUserMedia = null,
  createStream = defaultCreateStream,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deviceId = '',
  devices = [],
  deviceIds = {},
} = {}) {
  const errors = [];
  const added = {};
  let target = stream;

  for (const kind of KINDS) {
    if (!want.includes(kind)) continue;
    if (trackOf(target, kind)) continue;
    if (typeof getUserMedia !== 'function') {
      const unsupported = new Error('This browser cannot share a camera or microphone.');
      unsupported.name = 'NotSupportedError';
      errors.push(unsupported);
      continue;
    }
    try {
      const chosen = deviceId || deviceIds?.[kind] || '';
      const attempted = await captureDevice({ kind, getUserMedia, deviceId: chosen, devices, timeoutMs });
      errors.push(...attempted.errors);
      const track = attempted.track;
      if (!track) continue;
      if (!target) target = createStream();
      if (!target) {
        const unsupported = new Error('This browser cannot hold a live call.');
        unsupported.name = 'NotSupportedError';
        errors.push(unsupported);
        track.stop?.();
        continue;
      }
      attachTrack(target, track);
      added[kind] = track;
    } catch (error) {
      errors.push(error);
    }
  }

  return { stream: target, added, errors };
}

/** Stops everything the room is still holding. */
export function releaseTracks(stream) {
  for (const track of stream?.getTracks?.() || []) {
    try { track.stop(); } catch (_) { /* already stopped */ }
  }
}

export const MEDIA_KINDS = KINDS;
