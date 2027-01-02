/**
 * Screen sharing, which the Zoom Meeting SDK draws but never announces.
 *
 * Three rules live here, all learned from a live lesson:
 *
 * - A shared surface that holds the room shows the room inside itself, and that
 *   copy shows the room again. The room therefore covers its own stage *before*
 *   the browser's picker opens, so the capture can never contain the room —
 *   whatever the tutor picks: the whole screen, a desktop or one window.
 * - Waiting for a capture event is not enough. The SDK renders the meeting in
 *   its own frame and captures from there, so wrapping this page's
 *   `getDisplayMedia` misses it: the cover never appeared and the tutor shared a
 *   window showing the lesson inside itself. The guard is therefore armed by the
 *   press, and the capture watch is a bonus that releases it early.
 * - The SDK has two capture paths across its builds. Newer ones ask
 *   `getDisplayMedia`; older ones ask `getUserMedia` with a `chromeMediaSource`
 *   constraint. Both are watched, so a track that ends (Chrome's own "Stop
 *   sharing" bar) releases the guard even when the SDK never said a word.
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
 * Does this `getUserMedia` constraint ask for a screen?
 *
 * Zoom's older capture path passes the legacy Chrome desktop source instead of
 * calling `getDisplayMedia`, so the constraint, not the method, is the tell.
 */
export function isDisplayConstraints(constraints) {
  const video = constraints && typeof constraints === 'object' ? constraints.video : null;
  if (!video || typeof video !== 'object') return false;
  const mandatory = video.mandatory && typeof video.mandatory === 'object' ? video.mandatory : {};
  const source = String(video.chromeMediaSource || mandatory.chromeMediaSource || '').toLowerCase();
  if (source === 'desktop' || source === 'screen') return true;
  if (video.displaySurface) return true;
  const mediaSource = String(video.mediaSource || mandatory.mediaSource || '').toLowerCase();
  return mediaSource === 'screen' || mediaSource === 'window' || mediaSource === 'browser';
}

/**
 * Watch every display capture this page starts, through either browser API.
 * One wrapper per method is enough: the room only needs to know that a capture
 * began, that it ended, and that the picker was cancelled.
 */
export function watchDisplayCapture(mediaDevices, { onStart, onEnd, onCancel } = {}) {
  const noop = () => {};
  if (!mediaDevices) return noop;
  const existing = mediaDevices[HOOK_FLAG];
  if (existing?.restore) return existing.restore;

  const hooks = [];
  let current = null;

  const watchStream = (stream, isDisplay) => {
    if (!isDisplay) return stream;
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

  const wrap = (name, isDisplayCall) => {
    const original = mediaDevices[name];
    if (typeof original !== 'function') return;
    const capture = original.bind(mediaDevices);
    const wrapped = async (...args) => {
      let stream;
      try {
        stream = await capture(...args);
      } catch (error) {
        if (isDisplayCall(args[0]) && typeof onCancel === 'function') onCancel(error);
        throw error;
      }
      return watchStream(stream, isDisplayCall(args[0]));
    };
    try {
      mediaDevices[name] = wrapped;
      hooks.push({ name, original, wrapped });
    } catch {
      /* a locked-down browser keeps its own object; the guard still covers the room */
    }
  };

  wrap('getDisplayMedia', () => true);
  wrap('getUserMedia', (constraints) => isDisplayConstraints(constraints));

  if (!hooks.length) return noop;

  const restore = () => {
    for (const hook of hooks) {
      if (mediaDevices[hook.name] === hook.wrapped) mediaDevices[hook.name] = hook.original;
    }
    if (mediaDevices[HOOK_FLAG]?.restore === restore) delete mediaDevices[HOOK_FLAG];
    current = null;
  };

  try {
    Object.defineProperty(mediaDevices, HOOK_FLAG, { value: { restore }, configurable: true });
  } catch {
    return noop;
  }
  return restore;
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

/**
 * Can this device share a screen at all?
 *
 * A phone can watch a share but cannot start one: iOS and Android do not expose
 * display capture to a browser. The share request therefore asks a child on a
 * phone for nothing, instead of offering a button that cannot work.
 */
export function canShareScreen(mediaDevices, { maxTouchPoints = 0, userAgent = '' } = {}) {
  const mobile = /android|iphone|ipad|ipod|mobile/i.test(String(userAgent)) || Number(maxTouchPoints) > 1;
  if (mobile) {
    return {
      allowed: false,
      reason: 'mobile',
      message: 'Screen sharing needs a computer. A phone or tablet can watch a shared screen but cannot start one.',
    };
  }
  if (!mediaDevices || typeof mediaDevices.getDisplayMedia !== 'function') {
    return {
      allowed: false,
      reason: 'unsupported',
      message: 'This browser cannot share a screen. Chrome, Edge, Firefox and Safari on a computer can.',
    };
  }
  return { allowed: true, reason: '', message: '' };
}

/**
 * The words on the cover. It has to explain itself: it hides the lesson, and a
 * tutor who does not know why will think the room has broken.
 */
export function shareCoverCopy() {
  return {
    eyebrow: 'Sharing your screen',
    title: 'Your whole screen is shared',
    body: 'The room is covered here while you present, so the shared screen cannot show the lesson back to itself. Everyone still sees your screen and hears you.',
    stop: 'Stop sharing',
    show: 'Show the room anyway',
    hint: 'Sharing slides or a document? Show the room to see the class while your share continues.',
  };
}
