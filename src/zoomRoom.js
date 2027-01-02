/**
 * The rules of the embedded lesson room, kept free of the DOM so they can be
 * tested. src/zoomMeetingRoom.js does the rendering.
 *
 * The meeting itself is the Zoom Meeting SDK in Client View: Zoom draws the
 * room, Idilewa decides what a role may do in it. That is the difference from
 * the old hand-off, which left idilewa.com to reach a meeting page.
 */
export const ZOOM_CDN = 'https://source.zoom.us';
export const DEFAULT_SDK_VERSION = '6.10.5';
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** Where the browser fetches the SDK. The version is pinned on the server. */
export function zoomAssetUrls(version = DEFAULT_SDK_VERSION) {
  const pinned = VERSION_PATTERN.test(String(version)) ? String(version) : DEFAULT_SDK_VERSION;
  return {
    script: `${ZOOM_CDN}/${pinned}/zoom-meeting-${pinned}.min.js`,
    lib: `${ZOOM_CDN}/${pinned}/lib`,
    stylesheet: `${ZOOM_CDN}/${pinned}/ui/zoom-meetingsdk.css`,
  };
}

export function readRoomQuery(search = '') {
  const params = new URLSearchParams(search || '');
  return {
    room: (params.get('room') || '').trim(),
    watch: (params.get('watch') || '').trim(),
    left: params.get('left') === '1',
  };
}

export function sessionEndpoint(room, watch = '') {
  const query = new URLSearchParams({ room });
  if (watch) query.set('watch', watch);
  return `/api/zoom/session?${query.toString()}`;
}

/**
 * What each role may do in the room. An observer watches and listens: no
 * camera, no screen share, no recording control. The tutor owns the meeting;
 * the learner joins it as a normal participant.
 *
 * The same answers drive the lesson toolbar (src/zoomControlDock.js), so a
 * control is never offered to a role that cannot use it.
 */
export function roomCapabilities({ isHost = false, observer = false } = {}) {
  if (observer) {
    return {
      camera: false,
      microphone: false,
      screenShare: false,
      record: false,
      participants: true,
      chat: true,
      hostTools: false,
      reactions: true,
      raiseHand: false,
      breakoutRooms: false,
      captions: false,
      apps: false,
    };
  }
  return {
    camera: true,
    microphone: true,
    screenShare: true,
    record: Boolean(isHost),
    participants: true,
    chat: true,
    hostTools: Boolean(isHost),
    reactions: true,
    raiseHand: true,
    breakoutRooms: false,
    captions: false,
    apps: false,
  };
}

/** Zoom Meeting SDK `init` arguments for this role. */
export function zoomInitOptions({ session, leaveUrl, observer = false } = {}) {
  const isHost = session?.room?.isHost === true;
  return {
    leaveUrl,
    // A lesson is a conversation: the person speaking fills the centre of the
    // room and the other faces wait in the vertical rail at the top right.
    defaultView: 'speaker',
    theme: 'dark',
    showMeetingHeader: false,
    isSupportAV: true,
    isSupportChat: true,
    isSupportQA: false,
    isSupportPolling: false,
    isSupportBreakout: false,
    disableInvite: true,
    disableCallOut: true,
    disableZoomPhone: true,
    disableReport: true,
    disableRecord: !isHost,
    // An observer arrives with the camera off and stays that way.
    disablePreview: Boolean(observer),
    videoDrag: !observer,
    isLockBottom: true,
    leaveOnPageUnload: true,
    // The tutor presents whole documents, so the capture is asked for the
    // monitor by name. Zoom captures window-only when the meeting's owner turned
    // desktop sharing off (`controls.monitorTypeSurfaces: 'exclude'`,
    // `displaySurface: 'window'`) unless a sharingType is set, and a window that
    // holds the lesson loops the room into itself. Named, the SDK asks for the
    // screen and that branch is skipped.
    sharingType: 'monitor',
    screenShare: true,
    isSupportSharing: true,
    // The room must not present a second "join from your phone" step: Zoom dials
    // out from the host's account, which the school does not use.
    enableWaitingRoomPreview: false,
  };
}

/** Zoom Meeting SDK `join` arguments. The signature is minted per request on the server. */
export function zoomJoinOptions(session = {}) {
  return {
    meetingNumber: session.meetingNumber,
    userName: session.userName,
    ...(session.userEmail ? { userEmail: session.userEmail } : {}),
    passWord: session.password || '',
    signature: session.signature,
  };
}

/** The label under the Idilewa mark while the meeting runs. */
export function roomBadges({ session, observer = false } = {}) {
  const badges = [];
  if (observer) badges.push({ id: 'observer', label: 'Monitoring, camera off and muted' });
  if (session?.autoRecord) badges.push({ id: 'recording', label: 'Recording for safeguarding' });
  return badges;
}

export function joinRoleLabel({ isHost = false, observer = false } = {}) {
  if (observer) return 'Monitoring the lesson';
  return isHost ? 'You are the tutor: the room opens when you arrive' : 'You are joining as the learner';
}

/**
 * Zoom's numeric failure codes carry little meaning for a parent. These are the
 * ones a lesson can actually hit; everything else gets the general sentence.
 */
const JOIN_ERRORS = new Map([
  [3712, 'This lesson link has expired. Ask your tutor to open the room again.'],
  [3708, 'This lesson link is not valid yet. Check the time and try again.'],
  [3710, 'The tutor has not started the lesson yet. Stay on this page and try again in a moment.'],
  [3706, 'Zoom could not find this meeting. Ask your tutor to create the lesson again.'],
  [3711, 'This meeting is already in use by another session.'],
  [3001, 'The camera or microphone is not allowed in this browser yet. Allow it and try again.'],
]);

export function joinErrorMessage(error) {
  const code = Number(error?.errorCode ?? error?.code);
  if (JOIN_ERRORS.has(code)) return JOIN_ERRORS.get(code);
  const reason = typeof error?.reason === 'string' ? error.reason.trim() : '';
  if (/network|connection|timeout/i.test(reason)) {
    return 'The connection dropped before the lesson opened. Check your internet and try again.';
  }
  return 'The lesson room could not open. Try again, and if it keeps failing ask your tutor to reopen the room.';
}

/** Where the lesson room sends someone who has just left it. */
export function leavingUrl(roomId) {
  return `/lesson-room?room=${encodeURIComponent(roomId)}&left=1`;
}

/**
 * The footer controls the dock presses, kept beside the SDK it targets.
 *
 * Zoom 6.x renders share as a dropdown (`sharing-entry-button-container`, whose
 * trigger is `footer-button__button`), not as `.footer-button-share`. The old
 * selector matched nothing, so pressing Share opened no menu at all and the
 * tutor could not start a share from Idilewa's own toolbar.
 */
export const NATIVE_CONTROLS = {
  video: [
    '#zmmtg-root .footer-button-video',
    '#zmmtg-root .footer-button__video-container button',
    '#zmmtg-root [class*="footer-button"][class*="video"]',
    '#zmmtg-root button[aria-label*="video" i]',
  ],
  share: [
    '#zmmtg-root #sharing-entry-button-container-dropdown',
    '#zmmtg-root [feature-type="share"] button',
    '#zmmtg-root [feature-type="share"] [role="button"]',
    '#zmmtg-root [class*="sharing-entry"] [class*="footer-button__button"]',
    '#zmmtg-root button[aria-label*="share" i]',
    '#zmmtg-root button[aria-label*="screen" i]',
  ],
  record: [
    '#zmmtg-root .footer-button-record',
    '#zmmtg-root [class*="footer-button"][class*="record"]',
    '#zmmtg-root button[aria-label*="record" i]',
  ],
};

export function nativeControlSelectors(kind) {
  return NATIVE_CONTROLS[kind] ? [...NATIVE_CONTROLS[kind]] : [];
}

/**
 * An icon inside a control is not the control. Clicking one told the dock a
 * share had started when nothing had opened, so only a real trigger is pressed.
 */
export function pressableControl(element) {
  if (!element || typeof element.matches !== 'function') return false;
  if (element.matches('button, [role="button"], [id$="dropdown"]')) return true;
  return typeof element.className === 'string' && element.className.includes('footer-button__button');
}
