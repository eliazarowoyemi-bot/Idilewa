import { AUTH_STATE_CHANGED_EVENT } from './authState.js';
import { getCurrentUser } from './supabaseClient.js';

export const HOME_GATE_ID = 'idHomeRoleGate';
export const HANDOFF_DELAY_MS = 5000;
export const HOME_VISIT_KEY = 'idilewa_home_visit';
export const HOME_VISIT_PARAM = 'visit';
export const HOME_VISIT_VALUE = 'home';

const GATE_KINDS = {
  parent: 'parent',
  tutor: 'tutor',
  educator: 'tutor',
  child: 'learner',
  adult: 'learner',
};

const COPY = {
  parent: {
    title: 'Taking you to your dashboard',
    body: 'Your parent account belongs in the parent dashboard, where your children, their lessons and your payments live.',
    cta: 'Open the parent dashboard',
    href: '/parents.html#/parent-dashboard',
    hint: 'Children sign in with the sign-in name and code from their profile card at idilewa.com/learner-login.',
  },
  tutor: {
    title: 'Taking you to the tutor portal',
    body: 'Your tutor account belongs in the tutor portal, where your families, lessons and teaching requests live.',
    cta: 'Open the tutor portal',
    href: '/educator-portal.html#/tutor-dashboard',
    hint: 'Learners reach this space with the sign-in details their parent or guardian set for them.',
  },
  learner: {
    title: 'Your lessons are ready',
    body: 'Welcome back. Your learning space opens in a moment — pick up where you left off and start your next lesson.',
    cta: 'Start learning',
    href: '',
    hint: 'A parent or guardian can follow your progress from their family dashboard.',
  },
};

/** Parents and tutors hand off to their portal; learners carry on into the lessons. */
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
  const eyebrow = person ? `Signed In As ${person}` : 'Signed In';
  const action = copy.href
    ? `<a class="id-gate__primary" href="${copy.href}" data-gate-action="handoff">${copy.cta}</a>`
    : `<button class="id-gate__primary" type="button" data-gate-action="handoff">${copy.cta}</button>`;
  return `<div class="id-gate__card" role="dialog" aria-modal="true" aria-labelledby="idGateTitle" aria-describedby="idGateBody">
    <span class="id-gate__mark" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="27" stroke="currentColor" stroke-width="3" opacity=".35"/><path d="M24 39c-1-9 6-15 16-16 1 9-6 17-16 16Z" fill="currentColor"/><path d="M26 37c3-4 7-7.5 11-10.5" stroke="#07130E" stroke-width="2.4" stroke-linecap="round"/></svg></span>
    <p class="id-gate__eyebrow">${escapeHtml(eyebrow)}</p>
    <h1 id="idGateTitle">${copy.title}</h1>
    <p id="idGateBody" class="id-gate__body">${escapeHtml(copy.body)}</p>
    ${action}
    <p class="id-gate__hint">${escapeHtml(copy.hint)}</p>
    <span class="id-gate__progress" aria-hidden="true"></span>
  </div>`;
}

/**
 * Dashboard Home links add ?visit=home. Remember that choice for the tab so
 * signed-in parents and tutors can browse the homepage without the hand-off
 * card carrying them back to their dashboard.
 *
 * A `?view=` link is a deliberate request for one homepage section (the module
 * cards and the site nav use them), so it skips the hand-off for that page
 * load only — a plain visit to `/` later still greets the visitor.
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
 * A signed-in visitor is greeted by a short hand-off card that says who is
 * signed in and opens the page that belongs to them: the tutor portal, the
 * parent dashboard, or the learning space for a child. It moves on by itself
 * after a few seconds; the card's own button goes straight away.
 */
export function installHomeRoleGate({
  windowObject = typeof window !== 'undefined' ? window : null,
  documentObject = typeof document !== 'undefined' ? document : null,
  getUser = getCurrentUser,
  handoffDelayMs = HANDOFF_DELAY_MS,
} = {}) {
  if (!windowObject || !documentObject?.body) return () => {};

  let gate = null;
  let inerted = [];
  let timer = 0;
  let dismissed = '';
  const setTimer = windowObject.setTimeout ? windowObject.setTimeout.bind(windowObject) : setTimeout;
  const clearTimer = windowObject.clearTimeout ? windowObject.clearTimeout.bind(windowObject) : clearTimeout;

  function stopTimer() {
    if (!timer) return;
    clearTimer(timer);
    timer = 0;
  }

  function clearGate() {
    stopTimer();
    if (!gate) return;
    gate.remove();
    gate = null;
    inerted.forEach((element) => element.removeAttribute('inert'));
    inerted = [];
    documentObject.documentElement.classList.remove('id-gate-lock');
  }

  function handOff(kind, user) {
    stopTimer();
    const { href } = COPY[kind];
    if (href) {
      windowObject.location.assign(href);
      return;
    }
    dismissed = `${kind}:${user?.id || user?.email || ''}`;
    clearGate();
    const learning = documentObject.getElementById?.('learning');
    if (learning?.scrollIntoView) learning.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function showGate(kind, user) {
    const markup = gateMarkup(kind, user?.name || '');
    if (!markup) return;
    const container = documentObject.createElement('div');
    container.id = HOME_GATE_ID;
    container.className = 'id-gate';
    container.dataset.role = kind;
    container.innerHTML = markup;
    if (container.style?.setProperty) container.style.setProperty('--id-gate-handoff', `${handoffDelayMs}ms`);
    documentObject.body.append(container);
    gate = container;
    inerted = ['site-header', 'main']
      .map((id) => documentObject.getElementById(id))
      .filter(Boolean);
    inerted.forEach((element) => element.setAttribute('inert', ''));
    documentObject.documentElement.classList.add('id-gate-lock');

    container.querySelector('[data-gate-action="handoff"]')?.addEventListener('click', (event) => {
      if (COPY[kind].href) {
        stopTimer();
        return;
      }
      event.preventDefault();
      handOff(kind, user);
    });

    timer = setTimer(() => {
      timer = 0;
      handOff(kind, user);
    }, handoffDelayMs);
  }

  function sync() {
    if (homeVisitRequested(windowObject)) {
      clearGate();
      return;
    }
    let user = null;
    try {
      user = getUser();
    } catch {
      user = null;
    }
    const kind = roleGateKind(user?.role);
    if (!kind || dismissed === `${kind}:${user?.id || user?.email || ''}`) {
      clearGate();
      return;
    }
    if (gate?.dataset.role === kind) return;
    clearGate();
    showGate(kind, user);
  }

  sync();
  windowObject.addEventListener(AUTH_STATE_CHANGED_EVENT, sync);
  return () => {
    windowObject.removeEventListener(AUTH_STATE_CHANGED_EVENT, sync);
    clearGate();
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installHomeRoleGate();
}
