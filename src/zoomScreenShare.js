/**
 * Screen sharing, which the Zoom Meeting SDK draws but never announces.
 *
 * Two rules live here, both learned from a live lesson:
 *
 * - A shared screen that holds the room shows the room inside itself, and that
 *   copy shows the room again. The room therefore covers its own stage while a
 *   capture is live, which is the browser's version of Zoom minimising itself.
 * - The SDK captures whatever the meeting allows. A meeting whose owner turned
 *   desktop sharing off is captured window-only, which is how a tutor ended up
 *   sharing the lesson window instead of the whole screen. `sharingType` in
 *   `zoomInitOptions` asks for the monitor by name and skips that branch.
 *
 * The helpers stay free of the DOM so the capture watch can be tested.
 */
const HOOK_FLAG = '__idilewaDisplayCapture';

/** The video track a display capture hands back, or null for a stream without one. */
export function displayVideoTrack(stream) {
  if (!stream || typeof stream.getVideoTracks !== 'function') return null;
  const [track] = stream.getVideoTracks();
  return track || null;
}

/**
 * Watch the display capture this page starts. The SDK calls `getDisplayMedia`
 * on the same object the room holds, so one wrapper is enough to know when a
 * share begins, when the tutor closes Chrome's own "Stop sharing" bar, and when
 * they cancel the picker.
 */
export function watchDisplayCapture(mediaDevices, { onStart, onEnd, onCancel } = {}) {
  const noop = () => {};
  if (!mediaDevices || typeof mediaDevices.getDisplayMedia !== 'function') return noop;
  const existing = mediaDevices[HOOK_FLAG];
  if (existing?.restore) return existing.restore;

  const original = mediaDevices.getDisplayMedia;
  const capture = original.bind(mediaDevices);
  let current = null;

  const wrapped = async (...args) => {
    let stream;
    try {
      stream = await capture(...args);
    } catch (error) {
      if (typeof onCancel === 'function') onCancel(error);
      throw error;
    }
    const track = displayVideoTrack(stream);
    if (!track) return stream;
    current = stream;
    track.addEventListener('ended', () => {
      if (current !== stream) return;
      current = null;
      if (typeof onEnd === 'function') onEnd(stream);
    });
    if (typeof onStart === 'function') onStart(stream, track);
    return stream;
  };

  const restore = () => {
    if (mediaDevices.getDisplayMedia === wrapped) mediaDevices.getDisplayMedia = original;
    if (mediaDevices[HOOK_FLAG]?.restore === restore) delete mediaDevices[HOOK_FLAG];
    current = null;
  };

  try {
    mediaDevices.getDisplayMedia = wrapped;
    Object.defineProperty(mediaDevices, HOOK_FLAG, {
      value: { restore, current: () => current },
      configurable: true,
    });
  } catch {
    return noop;
  }
  return restore;
}

/** The stream this page is currently sharing, if the watch saw one. */
export function watchingStream(mediaDevices) {
  return mediaDevices?.[HOOK_FLAG]?.current?.() || null;
}

/** Stop a capture from our own button, which also fires the track's `ended`. */
export function stopDisplayStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return false;
  const tracks = stream.getTracks();
  if (!tracks.length) return false;
  for (const track of tracks) {
    try {
      track.stop();
    } catch {
      /* the track has already ended */
    }
  }
  return true;
}

/** The words on the cover. It has to explain itself: it hides the lesson. */
export function shareCoverCopy() {
  return {
    eyebrow: 'Sharing your screen',
    title: 'Your whole screen is shared',
    body: 'The room is covered here while you present, so the shared screen cannot show the lesson back to itself. Everyone still sees your screen and hears you.',
    stop: 'Stop sharing',
    show: 'Show the room anyway',
    hint: 'The room is hidden while you share. Stop sharing to bring it back.',
  };
}
