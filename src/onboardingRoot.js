import './onboarding.css';
import './authDialogLoader.js';
import { renderOnboardingPage } from './onboardingJourney.js';
import {
  getCurrentUser,
  getOptionalSessionAccessToken,
  getUserProgress,
  restoreAuthSession,
  signUp as createAccount,
} from './supabaseClient.js';

const root = document.createElement('div');
root.id = 'idilewa-onboarding-root';
document.body.prepend(root);

const ROUTE_PATHS = {
  'onboarding-splash': '/onboarding/splash',
  'onboarding-welcome': '/onboarding/welcome',
  'onboarding-role': '/onboarding/role',
  'onboarding-profile': '/onboarding/profile',
  'child-dashboard': '/dashboard/child',
  learn: '/learn',
  explore: '/explore',
  profile: '/profile',
};
const PATH_ROUTES = Object.fromEntries(Object.entries(ROUTE_PATHS).map(([route, path]) => [path, route]));
const LEGACY_ROUTES = {
  course: '/course.html',
  lesson: '/lesson.html',
  kids: '/kids.html',
  oriki: '/oriki.html',
  owe: '/owe.html',
  oral: '/oral.html',
  voices: '/voices.html',
  'heritage-library': '/heritage-library',
  'development-center': '/development-center.html',
};
const LANGUAGES = ['yoruba', 'igbo', 'hausa', 'swahili'];
const ICON_PATHS = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M19 12H5m6 6-6-6 6-6"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 5.5v16M8 7h8M8 11h7"/>',
  bell: '<path d="M18 9a6 6 0 1 0-12 0c0 4-2 5-2 5h16s-2-1-2-5m-7.5 11a2 2 0 0 0 3 0"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  code: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4m-2-11-4 14"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  game: '<path d="M6 11h4m-2-2v4m7-1h.01M18 10h.01M7 7h10a4 4 0 0 1 3.9 4.8l-1 4.1a2 2 0 0 1-3.3 1l-2.1-1.8h-4l-2.1 1.8a2 2 0 0 1-3.3-1l-1-4.1A4 4 0 0 1 7 7Z"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  play: '<path d="m9 6 10 6-10 6z" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/>',
  sparkles: '<path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  camera: '<path d="M14 5h-4l-2 2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  chart: '<path d="M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7"/>',
  crown: '<path d="m3 7 5 4 4-7 4 7 5-4-2 12H5z"/><path d="M5 22h14"/>',
  flame: '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-7-5-11-1 3-2 4-4 5-1-3-3-5-3-5s1 5-2 9a7 7 0 0 0 7 9Z"/><path d="M12 22a3 3 0 0 0 3-3c0-2-1-3-2-4-.5 1.5-1.5 2-2 2.5-1-1-1-2-1-2s-1 1.5-1 3.5a3 3 0 0 0 3 3Z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.7 1.5c-.8 1-2.2 1.5-2.2 3M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  trophy: '<path d="M8 21h8m-4-4v4m-5-18h10v5a5 5 0 0 1-10 0zM7 5H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7-7a4 4 0 0 1 0 8m5 9v-2a4 4 0 0 0-3-3.87"/>',
};
const icon = (name, size = 20) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.sparkles}</svg>`;
const state = { role: '', values: { child: {}, parent: {}, tutor: {} }, progress: [], progressUserId: '', splashTimer: 0 };

function pageFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return PATH_ROUTES[path] || '';
}

function goTo(route, params = {}, replace = false) {
  if (ROUTE_PATHS[route]) {
    const destination = new URL(ROUTE_PATHS[route], window.location.origin);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') destination.searchParams.set(key, String(value));
    });
    history[replace ? 'replaceState' : 'pushState'](null, '', `${destination.pathname}${destination.search}`);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (LEGACY_ROUTES[route]) {
    const destination = new URL(LEGACY_ROUTES[route], window.location.origin);
    if (route === 'course' || route === 'lesson') {
      const current = new URLSearchParams(window.location.search);
      const query = new URLSearchParams({
        lang: params.lang || current.get('lang') || 'yoruba',
        level: params.level || current.get('level') || 'beginner',
      });
      if (route === 'lesson') {
        query.set('module', params.module || current.get('module') || 'greetings');
        query.set('lesson', params.lesson || current.get('lesson') || 'beginner-01');
      }
      destination.hash = `#/${route}?${query}`;
    }
    window.location.assign(destination.href);
  }
}

function accountDestination(user) {
  if (user?.role === 'parent') return '/parents.html#/parent-dashboard';
  if (['educator', 'tutor'].includes(user?.role)) return '/educator-portal.html#/tutor-dashboard';
  if (user?.role === 'child') return '/dashboard/child';
  return '/profile';
}

function render() {
  window.clearTimeout(state.splashTimer);
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/dashboard/parent') {
    window.location.replace('/parents.html#/parent-dashboard');
    return;
  }
  if (path === '/dashboard/tutor') {
    window.location.replace('/educator-portal.html#/tutor-dashboard');
    return;
  }
  const page = pageFromLocation() || 'onboarding-splash';
  const query = new URLSearchParams(window.location.search);
  const user = getCurrentUser();
  if (page === 'child-dashboard' && user?.role !== 'child') {
    window.location.replace(user ? accountDestination(user) : '/parents.html#/parent-login');
    return;
  }
  if (page.startsWith('onboarding-') && user && !(page === 'onboarding-splash' && query.get('restart') === 'true')) {
    window.location.replace(accountDestination(user));
    return;
  }
  if (['child-dashboard', 'learn', 'profile'].includes(page) && user?.role === 'parent') {
    window.location.replace('/parents.html#/parent-dashboard');
    return;
  }
  if (['child-dashboard', 'learn', 'profile'].includes(page) && ['educator', 'tutor'].includes(user?.role)) {
    window.location.replace('/educator-portal.html#/tutor-dashboard');
    return;
  }
  if (page === 'onboarding-profile' && ['child', 'parent', 'tutor'].includes(query.get('role'))) state.role = query.get('role');
  document.body.classList.add('onboarding-experience', 'idilewa-root-onboarding');
  root.innerHTML = renderOnboardingPage(page, {
    user,
    role: state.role,
    values: state.values[state.role],
    language: query.get('lang') || user?.learning_language || 'yoruba',
    progressRecords: state.progress,
    icon,
  });
  document.title = `${({ 'onboarding-splash': 'Welcome', 'onboarding-welcome': 'Get started', 'onboarding-role': 'Choose your role', 'onboarding-profile': 'Profile setup', 'child-dashboard': 'Learning home', learn: 'Learn', explore: 'Explore culture', profile: 'Profile & plans' })[page] || 'Idilewa'} · Idilewa`;
  if (page === 'onboarding-splash') {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    state.splashTimer = window.setTimeout(() => {
      if ((pageFromLocation() || 'onboarding-splash') === 'onboarding-splash') goTo('onboarding-welcome');
    }, reducedMotion ? 100 : 2600);
  }
  if (['child-dashboard', 'learn', 'profile'].includes(page) && user?.id && state.progressUserId !== user.id) {
    state.progressUserId = user.id;
    void getUserProgress(user.id).then((records) => {
      if (getCurrentUser()?.id !== user.id) return;
      state.progress = Array.isArray(records) ? records : [];
      if (pageFromLocation() === page) render();
    }).catch(() => {
      state.progress = [];
    });
  }
}

function feedbackFor(form, message) {
  const output = form.querySelector('[data-onboarding-feedback]');
  if (output) {
    output.textContent = message;
    output.hidden = !message;
  }
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const avatarTrigger = event.target.closest('[data-action="toggle-avatar-picker"]');
  if (avatarTrigger) {
    const options = document.getElementById(avatarTrigger.getAttribute('aria-controls'));
    const expanded = avatarTrigger.getAttribute('aria-expanded') !== 'true';
    if (options) options.hidden = !expanded;
    avatarTrigger.setAttribute('aria-expanded', String(expanded));
    return;
  }
  const roleButton = event.target.closest('[data-action="onboarding-select-role"]');
  if (roleButton) {
    const role = roleButton.dataset.role;
    if (['child', 'parent', 'tutor'].includes(role)) {
      state.role = role;
      goTo('onboarding-profile', { role });
    }
    return;
  }
  const routeLink = event.target.closest('[data-route]');
  if (!routeLink) return;
  const route = routeLink.dataset.route;
  if (!ROUTE_PATHS[route] && !LEGACY_ROUTES[route]) return;
  event.preventDefault();
  const params = {};
  ['lang', 'level', 'module', 'lesson'].forEach((key) => { if (routeLink.dataset[key]) params[key] = routeLink.dataset[key]; });
  goTo(route, params);
}, true);

root.addEventListener('input', (event) => {
  const field = event.target;
  const form = field.closest('[data-onboarding-form]');
  if (!form || !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.type === 'password') return;
  const name = field.dataset.onboardingField;
  if (name) state.values[form.dataset.onboardingForm][name] = field.value;
});

root.addEventListener('change', (event) => {
  const field = event.target;
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
    const form = field.closest('[data-onboarding-form]');
    const name = field.dataset.onboardingField;
    if (form && name && field.type !== 'password') state.values[form.dataset.onboardingForm][name] = field.type === 'checkbox' ? field.checked : field.value;
  }
  if (field instanceof HTMLInputElement && field.name === 'avatar' && field.checked) {
    const preview = field.closest('.journey-form')?.querySelector('.journey-avatar-preview > img');
    if (preview) preview.src = field.dataset.avatarImage || '/assets/child-avatar-kente.png';
  }
  if (field.matches('[data-onboarding-language]')) goTo('learn', { lang: field.value });
});

root.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-onboarding-form]');
  if (!form) return;
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const button = form.querySelector('[type="submit"]');
  const originalLabel = button?.textContent || 'Continue';
  if (button) { button.disabled = true; button.textContent = 'Please wait…'; }
  feedbackFor(form, '');
  for (const [key, value] of data.entries()) {
    if (key !== 'password' && typeof value === 'string') state.values[form.dataset.onboardingForm][key] = value;
  }
  try {
    if (form.dataset.onboardingForm === 'parent') {
      const result = await createAccount({ name: String(data.get('name') || ''), email: String(data.get('email') || ''), phone: String(data.get('phone') || ''), password: String(data.get('password') || ''), role: 'parent', redirectRoute: 'parent-dashboard' });
      if (result.confirmationRequired) { feedbackFor(form, 'Your account is reserved. Check your email for the confirmation link before signing in.'); return; }
      window.location.assign('/parents.html#/parent-dashboard');
      return;
    }
    if (form.dataset.onboardingForm === 'tutor') {
      const result = await createAccount({
        name: String(data.get('name') || ''), email: String(data.get('email') || ''), password: String(data.get('password') || ''), role: 'educator', redirectRoute: 'tutor-dashboard',
        educatorProfile: { country: String(data.get('country') || ''), timeZone: String(data.get('timeZone') || ''), teachingSubject: String(data.get('teachingSubject') || ''), teachingExperience: String(data.get('teachingExperience') || ''), qualifications: String(data.get('qualifications') || '') },
      });
      if (result.confirmationRequired) { feedbackFor(form, 'Check your email to confirm your tutor account. Tutor access remains subject to Idilewa’s review.'); return; }
      window.location.assign('/educator-portal.html#/tutor-dashboard');
      return;
    }
    const parent = getCurrentUser();
    if (parent?.role !== 'parent') throw new Error('A parent or guardian account is required to create a child profile. Sign in or create a parent account first.');
    const token = await getOptionalSessionAccessToken();
    if (!token) throw new Error('Your parent session has expired. Sign in again before creating a child profile.');
    const language = String(data.get('language') || 'yoruba');
    const response = await fetch('/api/guardian/children', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        childName: String(data.get('childName') || ''), ageGroup: String(data.get('ageGroup') || ''), avatar: String(data.get('avatar') || 'a1'),
        languages: [language === 'swahili' ? 'kiswahili' : language], interests: [],
        parentName: String(data.get('parentName') || parent.name || ''), parentEmail: String(data.get('parentEmail') || parent.email || ''),
        relationship: String(data.get('relationship') || 'parent'), consent: data.get('consent') === 'on', marketingOptIn: false,
      }),
    });
    let result;
    try { result = await response.json(); } catch { throw new Error('The child-profile service returned an invalid response.'); }
    if (!response.ok) throw new Error(result?.error || 'The child profile could not be created.');
    feedbackFor(form, result?.message || 'The profile is awaiting parent or guardian consent confirmation.');
  } catch (error) {
    feedbackFor(form, error instanceof Error ? error.message : 'Your profile could not be created. Please try again.');
  } finally {
    if (button?.isConnected) { button.disabled = false; button.textContent = originalLabel; }
  }
});

window.addEventListener('popstate', render);

async function initializeOnboardingRoot() {
  if (new URLSearchParams(window.location.search).has('view')) return;
  try { await restoreAuthSession(); } catch { /* Keep the public onboarding flow available when session restoration is offline. */ }
  const currentUser = getCurrentUser();
  if (window.location.pathname === '/' && currentUser) {
    window.location.replace(accountDestination(currentUser));
  } else if (window.location.pathname === '/' || PATH_ROUTES[window.location.pathname.replace(/\/+$/, '') || '/']
    || ['/dashboard/parent', '/dashboard/tutor'].includes(window.location.pathname.replace(/\/+$/, '') || '/')) {
    render();
  }
}

void initializeOnboardingRoot();

