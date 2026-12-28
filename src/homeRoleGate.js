import { AUTH_STATE_CHANGED_EVENT } from './authState.js';
import { getCurrentUser } from './supabaseClient.js';

export const HOME_GATE_ID = 'idHomeRoleGate';
export const HOME_VISIT_KEY = 'idilewa_home_visit';
export const HOME_VISIT_PARAM = 'visit';
export const HOME_VISIT_VALUE = 'home';
export const HOME_GATE_DISMISS_KEY = 'idilewa_home_gate_dismissed';

const GATE_KINDS = {
  parent: 'parent',
  tutor: 'tutor',
  educator: 'tutor',
  child: 'learner',
  adult: 'learner',
};

const COPY = {
  parent: {
    body: 'Your dashboard has your children, their lessons and your payments.',
    cta: 'Open dashboard',
    href: '/parents.html#/parent-dashboard',
  },
  tutor: {
    body: 'Your portal has your families, lessons and teaching requests.',
    cta: 'Open tutor portal',
    href: '/educator-portal.html#/tutor-dashboard',
  },
  learner: {
    body: 'Your learning space is on this page — pick up where you left off.',
    cta: 'Go to my lessons',
    href: '#learning',
  },
};

/** Parents and tutors are pointed at their portal; learners stay in the lessons. */
export function roleGateKind(role) {
  return GATE_KINDS[role] || '';
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

/** Names stored in lowercase are shown in title case; mixed casing is left alone. */
export function displayName(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!clean) return '';
  if (clean !== clean.toLowerCase()) return clean;
  return clean.replace(/(^|[\s'’-])(\p{L})/gu, (_match, lead, letter) => lead + letter.toUpperCase());
}

export function gateMarkup(kind, name = '') {
  const copy = COPY[kind];
  if (!copy) return '';
  const person = displayName(name);
  const eyebrow = person ? `Signed in as ${person}` : 'Signed in';
  return `<div class="id-gate__bar">
    <span class="id-gate__mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 3.2C13 2.6 6.7 4.5 4 8.3c-2.2 3.1-.6 7.1 2.7 7.8 3.6.8 8.4-1.9 10.2-5.8-2.8 5.1-7.2 7.9-12.7 9.4"/></svg></span>
    <p class="id-gate__copy"><span class="id-gate__eyebrow">${escapeHtml(eyebrow)}</span><span class="id-gate__body">${escapeHtml(copy.body)}</span></p>
    <a class="id-gate__primary" href="${copy.href}">${copy.cta}</a>
    <button class="id-gate__dismiss" type="button" data-gate-action="dismiss" aria-label="Keep browsing this page"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  </div>`;
}

/**
 * A `?view=` link asks for one homepage section and a `?visit=home` link is the
 * portal's own Home button, so neither of them is greeted.
 */
export function homeVisitRequested(windowObject) {
  const search = windowObject?.location?.search || '';
  let requested = false;
  let sectionRequested = false;
  try {
    const params = new URLSearchParams(search);
    requested = params.get(HOME_VISIT_PARAM) === HOME_VISIT_VALUE;
    sectionRequested = Boolean(params.get('view'));
  } catch {
    requested = false;
    sectionRequested = false;
  }
  try {
    const storage = windowObject?.sessionStorage;
    if (requested) {
      storage?.setItem?.(HOME_VISIT_KEY, '1');
      return true;
    }
    return sectionRequested || storage?.getItem?.(HOME_VISIT_KEY) === '1';
  } catch {
    return requested || sectionRequested;
  }
}

/**
 * A signed-in visitor browsing the public homepage gets a quiet card in the
 * corner that says who is signed in and links to the page that belongs to them.
 *
 * It never moves the page on its own and never blocks it, because a parent who
 * taps Home has to be able to read the homepage. Dismissing it is remembered
 * for the browsing session.
 */
export function installHomeRoleGate({
  windowObject = typeof window !== 'undefined' ? window : null,
  documentObject = typeof document !== 'undefined' ? document : null,
  getUser = getCurrentUser,
} = {}) {
  if (!windowObject || !documentObject?.body) return () => {};

  let bar = null;
  let memoryDismissed = '';

  const keyFor = (kind, user) => `${kind}:${user?.id || user?.email || ''}`;

  function readDismissed() {
    try {
      return windowObject.sessionStorage?.getItem?.(HOME_GATE_DISMISS_KEY) || memoryDismissed;
    } catch {
      return memoryDismissed;
    }
  }

  function rememberDismissed(key) {
    memoryDismissed = key;
    try {
      windowObject.sessionStorage?.setItem?.(HOME_GATE_DISMISS_KEY, key);
    } catch {
      /* a browser that refuses storage still gets the in-memory dismissal */
    }
  }

  function clearBar() {
    if (!bar) return;
    bar.remove();
    bar = null;
  }

  function showBar(kind, user) {
    const markup = gateMarkup(kind, user?.name || '');
    if (!markup) return;
    const container = documentObject.createElement('div');
    container.id = HOME_GATE_ID;
    container.className = 'id-gate';
    container.dataset.role = kind;
    container.innerHTML = markup;
    documentObject.body.append(container);
    bar = container;
    container.querySelector('[data-gate-action="dismiss"]')?.addEventListener('click', () => {
      rememberDismissed(keyFor(kind, user));
      clearBar();
    });
    container.querySelector('.id-gate__primary')?.addEventListener('click', () => {
      rememberDismissed(keyFor(kind, user));
    });
  }

  function sync() {
    if (homeVisitRequested(windowObject)) {
      clearBar();
      return;
    }
    // A visitor finishing sign-in is being taken to their page; never flash the
    // corner card underneath the open account dialog.
    if (documentObject.getElementById?.('id-auth-dialog')?.open) {
      clearBar();
      return;
    }
    let user = null;
    try {
      user = getUser();
    } catch {
      user = null;
    }
    const kind = roleGateKind(user?.role);
    if (!kind) {
      clearBar();
      return;
    }
    if (readDismissed() === keyFor(kind, user)) {
      clearBar();
      return;
    }
    if (bar?.dataset.role === kind) return;
    clearBar();
    showBar(kind, user);
  }

  sync();
  windowObject.addEventListener(AUTH_STATE_CHANGED_EVENT, sync);
  return () => {
    clearBar();
    windowObject.removeEventListener(AUTH_STATE_CHANGED_EVENT, sync);
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.body) {
  installHomeRoleGate();
}
