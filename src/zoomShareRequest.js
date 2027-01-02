/**
 * The tutor-to-child screen share request.
 *
 * A child never starts a share on their own. The tutor asks, the child answers on
 * a card, and only an explicit Allow opens the capture. The state lives here so
 * the room, the popup and the tests read one version of it.
 *
 * The statuses are a small machine:
 *
 *   idle -> asked -> sharing      the child allowed it
 *   idle -> asked -> declined     the child said no
 *   asked|sharing -> idle         the tutor withdrew, stopped it, or it ended
 */
export const SHARE_REQUEST_STATUS = Object.freeze({
  idle: 'idle',
  asked: 'asked',
  sharing: 'sharing',
  declined: 'declined',
});

export const EMPTY_SHARE_REQUEST = Object.freeze({
  status: SHARE_REQUEST_STATUS.idle,
  childName: '',
  tutorName: '',
  at: 0,
});

function clean(value, limit = 60) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, limit);
}

/**
 * One reducer for both sides. `role` decides what an action means: the tutor
 * asks and stops, the child allows, declines, and reports the capture starting.
 */
export function shareRequestReducer(state, action = {}) {
  const current = { ...EMPTY_SHARE_REQUEST, ...(state || {}) };
  const type = String(action.type || '');
  const at = Number.isFinite(action.at) ? Number(action.at) : Date.now();
  switch (type) {
    case 'request':
      return { ...current, status: SHARE_REQUEST_STATUS.asked, tutorName: clean(action.tutorName) || current.tutorName, at };
    case 'allow':
      return { ...current, status: SHARE_REQUEST_STATUS.sharing, childName: clean(action.childName) || current.childName, at };
    case 'decline':
      return { ...current, status: SHARE_REQUEST_STATUS.declined, childName: clean(action.childName) || current.childName, at };
    case 'start':
      return { ...current, status: SHARE_REQUEST_STATUS.sharing, at };
    case 'stop':
    case 'reset':
      return { ...EMPTY_SHARE_REQUEST, at };
    default:
      return current;
  }
}

/** True while the child may open Share: the tutor asked and nothing is running. */
export function shareRequestOpen(state) {
  const status = (state || {}).status;
  return status === SHARE_REQUEST_STATUS.asked || status === SHARE_REQUEST_STATUS.sharing;
}

export function childIsSharing(state) {
  return (state || {}).status === SHARE_REQUEST_STATUS.sharing;
}

/**
 * The words on the child's card and the tutor's notices. Written for a child of
 * any age and for a parent reading over their shoulder.
 */
export function shareRequestCopy(state = {}, { tutorName = 'Your tutor', childName = 'Your learner' } = {}) {
  const who = clean((state || {}).tutorName) || tutorName;
  const learner = clean((state || {}).childName) || childName;
  return {
    askTitle: 'Your tutor wants you to share your screen',
    askBody: `${who} asked to see your screen so you can work through the activity together. Nothing is shared until you press Allow sharing.`,
    allow: 'Allow sharing',
    decline: 'Decline',
    sharingTitle: 'You are sharing your screen',
    sharingBody: 'Your tutor can see your screen now. Press Stop sharing at any time.',
    waiting: `Waiting for ${learner} to allow screen sharing.`,
    declinedNotice: `${learner} declined to share their screen.`,
    deviceNotice: `${learner}'s device cannot share a screen. A phone or tablet can watch your screen but cannot start its own.`,
    sharingNotice: `${learner} is sharing their screen.`,
    stoppedNotice: `${learner} stopped sharing their screen.`,
    shareSelf: 'Share my screen',
    request: 'Request child to share screen',
    stopChild: 'Stop child sharing',
    stopped: 'Screen sharing stopped.',
  };
}
