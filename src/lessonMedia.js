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

// A webcam that refuses the facingMode hint still works with a plain request,
// and a plain request is the difference between a tutor being seen or not.
const NEEDS_PLAIN_VIDEO = /^(OverconstrainedError|NotFoundError|DevicesNotFoundError|TypeError)$/;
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

export function mediaConstraints(kind) {
  if (kind === 'video') {
    return { video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false };
  }
  return { video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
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
      let captured;
      try {
        captured = await withTimeout(getUserMedia(mediaConstraints(kind)), timeoutMs, kind);
      } catch (first) {
        if (kind !== 'video' || !NEEDS_PLAIN_VIDEO.test(String(first?.name || ''))) throw first;
        captured = await withTimeout(getUserMedia(PLAIN_VIDEO), timeoutMs, kind);
      }
      const track = trackOf(captured, kind);
      if (!track) {
        // A device that answers with no live track is a failure, and silence is
        // what made this look like a dead button.
        const dead = new Error(`The ${kind} gave no live track.`);
        dead.name = 'NoLiveTrackError';
        errors.push(dead);
        captured?.getTracks?.().forEach((item) => { try { item.stop(); } catch (_) { /* already gone */ } });
        continue;
      }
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
