import { AUTH_STATE_CHANGED_EVENT } from './authState.js';
import { getCurrentUser, signOut } from './supabaseClient.js';

export const HOME_GATE_ID = 'idHomeRoleGate';

const GATE_KINDS = { parent: 'parent', tutor: 'tutor', educator: 'tutor' };

const COPY = {
  parent: {
    eyebrow: 'Signed in as a parent',
    dashboardLabel: 'Open the family dashboard',
    dashboardHref: '/parents.html#/parent-dashboard',
    body: 'Your parent account opens the family dashboard, not the lessons. Lessons, games and stories on this page belong to the child profiles you manage.',
  },
  tutor: {
    eyebrow: 'Signed in as a tutor',
    dashboardLabel: 'Open the tutor portal',
    dashboardHref: '/educator-portal.html#/tutor-dashboard',
    body: 'Your tutor account opens the tutor portal, not the lessons. This learning space is for the children and families you teach.',
  },
};

/** Parents and tutors get their own portal; learners (child, adult) use the learning space. */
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

export function gateMarkup(kind, name = '') {
  const copy = COPY[kind];
  if (!copy) return '';
  const greeting = name ? `Signed in as ${escapeHtml(name)}` : copy.eyebrow;
  return `<div class="id-gate__card" role="dialog" aria-modal="true" aria-labelledby="idGateTitle" aria-describedby="idGateBody">
    <span class="id-gate__mark" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="27" stroke="currentColor" stroke-width="3" opacity=".35"/><path d="M24 39c-1-9 6-15 16-16 1 9-6 17-16 16Z" fill="currentColor"/><path d="M26 37c3-4 7-7.5 11-10.5" stroke="#07130E" stroke-width="2.4" stroke-linecap="round"/></svg></span>
    <p class="id-gate__eyebrow">${greeting}</p>
    <h1 id="idGateTitle">This is the children’s learning space</h1>
    <p id="idGateBody" class="id-gate__body">${escapeHtml(copy.body)}</p>
    <a class="id-gate__primary" href="${copy.dashboardHref}">${copy.dashboardLabel}</a>
    <button class="id-gate__secondary" type="button" data-gate-action="use-child-account">Sign out and use a child’s account</button>
    <p class="id-gate__hint">Children sign in with the sign-in name and code from their profile card at idilewa.com/learner-login.</p>
  </div>`;
}

/**
 * The homepage is the learner's space. A signed-in parent or tutor is held on
 * this gate instead, because their account belongs in a portal.
 */
export function installHomeRoleGate({
  windowObject = typeof window !== 'undefined' ? window : null,
  documentObject = typeof document !== 'undefined' ? document : null,
  getUser = getCurrentUser,
  signOutUser = signOut,
} = {}) {
  if (!windowObject || !documentObject?.body) return () => {};

  let gate = null;
  let inerted = [];

  function clearGate() {
    if (!gate) return;
    gate.remove();
    gate = null;
    inerted.forEach((element) => element.removeAttribute('inert'));
    inerted = [];
    documentObject.documentElement.classList.remove('id-gate-lock');
  }

  function showGate(kind, name) {
    const markup = gateMarkup(kind, name);
    if (!markup) return;
    const container = documentObject.createElement('div');
    container.id = HOME_GATE_ID;
    container.className = 'id-gate';
    container.dataset.role = kind;
    container.innerHTML = markup;
    documentObject.body.append(container);
    gate = container;
    inerted = ['site-header', 'main']
      .map((id) => documentObject.getElementById(id))
      .filter(Boolean);
    inerted.forEach((element) => element.setAttribute('inert', ''));
    documentObject.documentElement.classList.add('id-gate-lock');

    container.querySelector('[data-gate-action="use-child-account"]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = 'Signing out…';
      try {
        await signOutUser();
      } catch {
        // A failed sign-out still clears the cached user, so carry on to the child sign-in page.
      }
      windowObject.location.assign('/learner-login.html');
    });
  }

  function sync() {
    let user = null;
    try {
      user = getUser();
    } catch {
      user = null;
    }
    const kind = roleGateKind(user?.role);
    if (!kind) {
      clearGate();
      return;
    }
    if (gate?.dataset.role === kind) return;
    clearGate();
    showGate(kind, user?.name || '');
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
