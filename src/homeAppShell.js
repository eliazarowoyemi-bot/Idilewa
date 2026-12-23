/*
 * Homepage app shell: a Duolingo-style, mobile-first 3-zone layout.
 *
 *  - Under 768px: fixed 56px status bar, 420px centered canvas, 64px tab bar.
 *  - From 768px: fixed 220px left rail, centered learning column (<=560px),
 *    and a sticky 300px right sidebar on wide desktops.
 *  - Lessons and Code Playground games open as distraction-free 100dvh views.
 *
 * Existing inline learning, voice, dictionary, tutor, heritage and game logic
 * is preserved. This module only wraps the public glue functions (go,
 * openCodeGame, closeCodeGame, answer, move, completeAndNext, renderLesson)
 * and adds optimistic feedback, stats and navigation chrome.
 */

const ICONS = {
  learn: '<path d="M12 6c-2-1.5-5-1.5-8-1v13c3-.5 6-.5 8 1 2-1.5 5-1.5 8-1v-13c-3-.5-6-.5-8 1Z"/><path d="M12 6v13"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  practise: '<rect x="9" y="3" width="6" height="10" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  stories: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H19"/>',
  profile: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  flame: '<path d="M12 3c.6 3 4 4.3 4 8a4 4 0 0 1-8 0c0-2 1.3-3 2.2-4.6.9.8 1.5 1.7 1.8 2.5C12.6 7.2 12.2 5 12 3Z"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1L3.2 9.4l6.1-.9z"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7.5 4 4 0 0 1 19 10.5C19 15.6 12 20 12 20Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  leaf: '<path d="M12 21v-7"/><path d="M12 14c0-3.5 2.8-6.5 6.5-6.5C18.5 11 15.5 14 12 14Z"/><path d="M12 14c0-2.8-2.2-5.5-5.5-5.5C6.5 11.3 8.8 14 12 14Z"/>',
};

const TABS = [
  { id: 'learn', label: 'Learn', icon: 'learn' },
  { id: 'code', label: 'Code', icon: 'code' },
  { id: 'practise', label: 'Practise', icon: 'practise' },
  { id: 'stories', label: 'Stories', icon: 'stories' },
  { id: 'profile', label: 'Profile', icon: 'profile' },
];

const TAB_ROOTS = { learn: 'home', code: 'codeLab', practise: 'studio', stories: 'heritageLab', profile: 'progress' };

const SECTION_TAB = {
  home: 'learn',
  academy: 'learn',
  learning: 'learn',
  codeLab: 'code',
  discoveryGames: 'code',
  'fruit-maths': 'code',
  'orbit-code-game': 'code',
  'hide-seek-game': 'code',
  'arcade-merged-pane': 'code',
  studio: 'practise',
  aiChat: 'practise',
  heritageLab: 'stories',
  tutors: 'stories',
  testimonials: 'stories',
  progress: 'profile',
};

const SUBVIEWS = {
  practise: [
    { id: 'studio', label: 'Dictionary' },
    { id: 'aiChat', label: 'Tutor' },
  ],
  stories: [
    { id: 'heritageLab', label: 'Heritage' },
    { id: 'tutors', label: 'Live Tutors' },
    { id: 'testimonials', label: 'Learner Stories' },
  ],
};

const GAME_ORDER = ['first', 'orbit', 'seek', 'fruit', 'science', 'chefs', 'adventure', 'mouse', 'pet', 'zombie', 'temple'];
const GAME_NAMES = {
  'First Programme': 'first',
  'Orbit Breaker': 'orbit',
  'Hide & Seek': 'seek',
  'Fruit Maths': 'fruit',
  'Science Lab': 'science',
  'Little Chefs': 'chefs',
  'Super Adventure': 'adventure',
  'Cat & Mouse Mischief': 'mouse',
  'Little Pet Guardian': 'pet',
  'Zombies Are Coming!': 'zombie',
  'Temple Escape Run': 'temple',
};

const CODE_LANGS = { yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa', sw: 'Swahili' };
const CODE_BY_LANG = { 'Yorùbá': 'yo', 'Igbo': 'ig', 'Hausa': 'ha', 'Swahili': 'sw' };
const NAME_TO_AI = { 'Yorùbá': 'Yorùbá', 'Igbo': 'Igbo', 'Hausa': 'Hausa', 'Swahili': 'Kiswahili' };
const AI_TO_NAME = { 'Yorùbá': 'Yorùbá', 'Igbo': 'Igbo', 'Hausa': 'Hausa', 'Kiswahili': 'Swahili' };

const STATS_KEY = 'idilewa-app-stats';
const LANG_KEY = 'idilewa-app-language';

// Tell route wrappers (standaloneAppRoutes) that in-page tabs own navigation.
window.__idAppShell = true;
document.body?.classList.add('id-app');

let currentTab = 'learn';
let activeGameId = null;
let languageGuard = false;
let quizWasOpen = false;
let stats = { streak: 1, lastDay: '', hearts: 5, bonusPoints: 0 };
let guideNode = null;
let focusFrame = 0;

const svg = (name) => `<svg class="app-icon app-icon--${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const byId = (id) => document.getElementById(id);

function dayStamp(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function yesterdayStamp() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return dayStamp(date);
}

function getProgressData() {
  const live = window.__idAppBridge?.getProgress?.();
  if (live && typeof live === 'object') return live;
  try {
    return JSON.parse(localStorage.getItem('idilewa-progress') || '{}') || {};
  } catch {
    return {};
  }
}

function completedStageCount() {
  const data = getProgressData();
  return Object.values(data).reduce((total, list) => (
    total + (Array.isArray(list) ? list.filter((value) => Number.isInteger(value) && value >= 0 && value < 20).length : 0)
  ), 0);
}

function loadStats() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STATS_KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  const today = dayStamp();
  let streak = Number.isFinite(Number(saved.streak)) && Number(saved.streak) > 0 ? Math.round(Number(saved.streak)) : 1;
  if (saved.lastDay && saved.lastDay !== today) {
    streak = saved.lastDay === yesterdayStamp() ? streak + 1 : 1;
  }
  const next = {
    streak,
    lastDay: today,
    hearts: Number.isFinite(Number(saved.hearts)) ? Math.min(5, Math.max(0, Math.round(Number(saved.hearts)))) : 5,
    bonusPoints: Number.isFinite(Number(saved.bonusPoints)) ? Math.max(0, Math.round(Number(saved.bonusPoints))) : 0,
  };
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(next));
  } catch {
    /* storage can be unavailable in private mode */
  }
  return next;
}

function saveStats() {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* ignore */
  }
}

function totalPoints() {
  return completedStageCount() * 10 + stats.bonusPoints;
}

function renderStats() {
  const values = { streak: stats.streak, points: totalPoints(), hearts: stats.hearts };
  document.querySelectorAll('[data-mirror]').forEach((element) => {
    const key = element.getAttribute('data-mirror');
    if (key in values) element.textContent = String(values[key]);
  });
  const heartsButton = byId('appHeartsBtn');
  if (heartsButton) heartsButton.setAttribute('aria-label', `Hearts: ${stats.hearts} of 5. Open the language challenge`);
}

function refreshSideProgress() {
  const box = byId('appSideProgress');
  if (!box) return;
  const data = getProgressData();
  const entries = Object.entries(data)
    .map(([key, list]) => ({ name: key.replaceAll('|', ' · '), count: Array.isArray(list) ? list.length : 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);
  const chip = byId('appSidePercent');
  const top = entries[0];
  if (chip) chip.textContent = `${top ? top.count : 0} ${top && top.count === 1 ? 'stage' : 'stages'}`;
  if (!entries.length) {
    box.innerHTML = '<p class="app-side-empty">No stages yet. Pick a language and finish your first stage.</p>';
    return;
  }
  box.innerHTML = entries.slice(0, 2).map((entry) => {
    const count = entry.count;
    const legPercent = ((count - 1) % 20 + 1) * 5;
    return `<div class="app-side-progress">
      <div class="app-side-progress__row"><span>${escapeHtml(entry.name)}</span><b>${count} ${count === 1 ? 'stage' : 'stages'} · endless</b></div>
      <div class="app-side-bar" role="progressbar" aria-label="${escapeHtml(entry.name)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${legPercent}"><span style="width:${legPercent}%"></span></div>
    </div>`;
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Chrome builders                                                     */
/* ------------------------------------------------------------------ */

function statMirrorMarkup() {
  return `
    <span class="app-stat" aria-label="Day streak"><span class="app-stat__icon app-stat__icon--flame">${svg('flame')}</span><span class="app-stat__value" data-mirror="streak">1</span></span>
    <span class="app-stat" aria-label="Points"><span class="app-stat__icon app-stat__icon--star">${svg('star')}</span><span class="app-stat__value" data-mirror="points">0</span></span>
    <button type="button" class="app-stat app-stat--heart" id="appHeartsBtn" aria-label="Hearts"><span class="app-stat__icon app-stat__icon--heart">${svg('heart')}</span><span class="app-stat__value" data-mirror="hearts">5</span></button>
  `;
}

function buildTopbar() {
  if (byId('appTopbar')) return;
  const topbar = document.createElement('header');
  topbar.id = 'appTopbar';
  topbar.className = 'app-topbar';
  topbar.innerHTML = `
    <div class="app-topbar__inner">
      <label class="app-lang" for="appLanguage">
        <span class="app-lang__label">Language</span>
        <select id="appLanguage" aria-label="Active language">
          <option value="Yorùbá">Yorùbá</option>
          <option value="Igbo">Igbo</option>
          <option value="Hausa">Hausa</option>
          <option value="Swahili">Kiswahili</option>
        </select>
      </label>
      <div class="app-stats" role="group" aria-label="Your learning stats">${statMirrorMarkup()}</div>
    </div>`;
  document.body.prepend(topbar);
  // The heart button markup is shared by topbar, tablet bar and focus bars;
  // keep one real button with the appHeartsBtn id.
  topbar.querySelectorAll('.app-stat--heart').forEach((button, index) => {
    if (index > 0) button.remove();
  });
}

function buildRail() {
  if (byId('appRail')) return;
  const rail = document.createElement('aside');
  rail.id = 'appRail';
  rail.className = 'app-rail';
  rail.setAttribute('aria-label', 'Ìdíléwa navigation');
  rail.innerHTML = `
    <a class="app-rail__brand" href="/" aria-label="Ìdíléwa home">
      <span class="app-rail__mark" aria-hidden="true">${svg('leaf')}</span>
      <span class="app-rail__copy"><strong>Ìdíléwa</strong><small>Our Language. Our Future.</small></span>
    </a>
    <nav class="app-rail__nav" aria-label="Main sections">
      ${TABS.map((tab) => `<button type="button" class="app-tab app-rail__tab" data-app-tab="${tab.id}"><span class="app-tab__icon">${svg(tab.icon)}</span><span class="app-tab__label">${tab.label}</span></button>`).join('')}
    </nav>
    <div class="app-rail__foot">
      <a class="app-btn app-btn--ghost" href="/login">Sign in</a>
      <button type="button" class="app-btn app-btn--primary" data-app-goto="academy">Get started</button>
    </div>`;
  document.body.insertBefore(rail, byId('appTopbar') || document.body.firstChild);
}

function buildTabbar() {
  if (byId('appTabs')) return;
  const tabbar = document.createElement('nav');
  tabbar.id = 'appTabs';
  tabbar.className = 'app-tabbar';
  tabbar.setAttribute('aria-label', 'Main sections');
  tabbar.innerHTML = TABS.map((tab) => (
    `<button type="button" class="app-tab" data-app-tab="${tab.id}"><span class="app-tab__icon">${svg(tab.icon)}</span><span class="app-tab__label">${tab.label}</span></button>`
  )).join('');
  document.body.append(tabbar);
}

function buildSidebar() {
  if (byId('appSidebar')) return;
  const sidebar = document.createElement('aside');
  sidebar.id = 'appSidebar';
  sidebar.className = 'app-sidebar';
  sidebar.setAttribute('aria-label', 'Learning summary');
  sidebar.innerHTML = `
    <section class="app-side-card app-side-stats" aria-label="Your stats">
      <div class="app-side-stat"><span class="app-side-stat__icon app-stat__icon--flame">${svg('flame')}</span><strong data-mirror="streak">1</strong><small>Day streak</small></div>
      <div class="app-side-stat"><span class="app-side-stat__icon app-stat__icon--star">${svg('star')}</span><strong data-mirror="points">0</strong><small>Points</small></div>
      <div class="app-side-stat"><span class="app-side-stat__icon app-stat__icon--heart">${svg('heart')}</span><strong data-mirror="hearts">5</strong><small>Hearts</small></div>
    </section>
    <section class="app-side-card app-side-progress-card" aria-label="My progress">
      <div class="app-side-head"><h2>my progress</h2><span class="app-side-chip" id="appSidePercent">0 stages</span></div>
      <div id="appSideProgress"></div>
      <button type="button" class="app-btn app-btn--soft" data-app-tab="profile">View my progress</button>
    </section>
    <section class="app-side-card app-side-guide" id="appSidebarGuide" aria-label="Play and Create vocabulary guide"></section>`;
  document.body.append(sidebar);
}

function buildTabletStats() {
  if (byId('appTabletStats')) return;
  const bar = document.createElement('div');
  bar.id = 'appTabletStats';
  bar.className = 'app-tablet-stats';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Your learning stats');
  bar.innerHTML = statMirrorMarkup();
  bar.querySelectorAll('.app-stat--heart').forEach((button) => {
    // Only the top bar owns the interactive heart button.
    const span = document.createElement('span');
    span.className = 'app-stat app-stat--heart';
    span.innerHTML = button.innerHTML;
    button.replaceWith(span);
  });
  bar.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  return bar;
}

function buildSubnav() {
  if (byId('appSubnav')) return;
  const nav = document.createElement('nav');
  nav.id = 'appSubnav';
  nav.className = 'app-subnav';
  nav.setAttribute('aria-label', 'Section views');
  nav.hidden = true;
  const main = byId('main');
  if (main) main.prepend(nav);
}

function buildProfilePanel() {
  if (byId('appProfile')) return;
  const progress = byId('progress');
  if (!progress) return;
  const panel = document.createElement('section');
  panel.id = 'appProfile';
  panel.className = 'app-profile';
  panel.setAttribute('aria-label', 'Account and links');
  panel.innerHTML = `
    <div class="app-profile__card">
      <h2>your account</h2>
      <p>Save your progress across devices and keep your learning streak.</p>
      <div class="app-profile__actions">
        <a class="app-btn app-btn--primary" href="/login">Sign in</a>
        <button type="button" class="app-btn app-btn--ghost" data-app-goto="academy">Get started</button>
      </div>
      <nav class="app-profile__links" aria-label="About Ìdíléwa">
        <a href="/about.html">About Us</a>
        <button type="button" data-app-footer="faq">FAQ</button>
        <button type="button" data-app-footer="pricing">Pricing</button>
        <a href="/creative-studio.html">Creative Studio</a>
        <a href="/development-center.html">Development Centre</a>
      </nav>
    </div>`;
  progress.append(panel);
}

function buildLessonChrome() {
  if (byId('lessonFocusBar')) return;
  const learning = byId('learning');
  if (!learning) return;
  const top = document.createElement('div');
  top.id = 'lessonFocusBar';
  top.className = 'app-focus-bar';
  top.innerHTML = `
    <button type="button" class="app-focus-close" id="lessonClose" aria-label="Close lesson">${svg('close')}</button>
    <div class="app-focus-progress" id="lessonFocusTrack" role="progressbar" aria-label="Stage progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="5"><span id="lessonFocusProgress"></span></div>
    <div class="app-focus-hearts" aria-label="Hearts remaining">${svg('heart')}<span data-mirror="hearts">5</span></div>`;
  const bottom = document.createElement('div');
  bottom.id = 'lessonThumbBar';
  bottom.className = 'app-thumb-bar';
  bottom.innerHTML = `
    <button type="button" class="app-thumb-back" id="lessonPrev" aria-label="Previous stage">←</button>
    <button type="button" class="app-thumb-btn" id="lessonFocusAction">Check answer</button>`;
  // Bars live inside the lesson section so the lesson isolation observer
  // (hidden/inert on background siblings) never hides them.
  learning.prepend(top);
  learning.append(bottom);
}

function buildGameChrome() {
  if (byId('gameFocusBar')) return;
  const codeLab = byId('codeLab');
  if (!codeLab) return;
  const top = document.createElement('div');
  top.id = 'gameFocusBar';
  top.className = 'app-focus-bar';
  top.innerHTML = `
    <button type="button" class="app-focus-close" id="gameClose" aria-label="Close game">${svg('close')}</button>
    <div class="app-focus-progress" id="gameFocusTrack" role="progressbar" aria-label="Game progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="9"><span id="gameFocusProgress"></span></div>
    <div class="app-focus-hearts" aria-label="Hearts remaining">${svg('heart')}<span data-mirror="hearts">5</span></div>`;
  const bottom = document.createElement('div');
  bottom.id = 'gameThumbBar';
  bottom.className = 'app-thumb-bar';
  bottom.innerHTML = '<button type="button" class="app-thumb-btn" id="gameFocusAction">Start</button>';
  // Bars live inside the game section so the lesson isolation observer
  // (hidden/inert on background siblings) never hides them.
  codeLab.prepend(top);
  codeLab.append(bottom);
}

/* ------------------------------------------------------------------ */
/* Tabs, views and reveal                                              */
/* ------------------------------------------------------------------ */

function syncSubnav(tab, currentId) {
  const nav = byId('appSubnav');
  if (!nav) return;
  const views = SUBVIEWS[tab];
  if (!views) {
    nav.hidden = true;
    nav.innerHTML = '';
    return;
  }
  nav.hidden = false;
  nav.innerHTML = views.map((view) => (
    `<button type="button" class="app-subtab${view.id === currentId ? ' is-active' : ''}" data-app-goto="${view.id}"${view.id === currentId ? ' aria-current="page"' : ''}>${view.label}</button>`
  )).join('');
}

function markRevealed(id) {
  const element = byId(id);
  if (!element) return;
  const scope = element.tagName === 'SECTION' ? element : element.closest('section') || element;
  scope.querySelectorAll('.id-reveal').forEach((node) => node.classList.add('is-visible', 'is-in', 'is-revealed'));
  if (scope.classList?.contains('id-reveal')) scope.classList.add('is-visible', 'is-in', 'is-revealed');
}

function syncLanguageFromState() {
  const name = window.__idAppBridge?.getLang?.();
  const top = byId('appLanguage');
  if (name && top && top.value !== name) top.value = name;
}

function syncShell(id) {
  const normalized = id === 'discoveryGames' ? 'codeLab' : id;
  const tab = SECTION_TAB[normalized] || currentTab || 'learn';
  currentTab = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll('[data-app-tab]').forEach((button) => {
    const active = button.getAttribute('data-app-tab') === tab;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  syncSubnav(tab, normalized);
  syncLanguageFromState();
  refreshSideProgress();
  renderStats();
  markRevealed(id === 'discoveryGames' ? 'codeLab' : id);
  if (normalized === 'learning') scheduleLessonFocus();
}

/* ------------------------------------------------------------------ */
/* Language selection                                                  */
/* ------------------------------------------------------------------ */

function syncLanguageSelects(name, source = null) {
  const code = CODE_BY_LANG[name];
  const setValue = (id, value) => {
    const element = byId(id);
    if (!element || element === source || element.value === value) return;
    element.value = value;
    if (element.dataset.appLanguageBound === 'true') element.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const top = byId('appLanguage');
  if (top && top !== source) top.value = name;
  setValue('studioLang', name);
  setValue('aiLang', NAME_TO_AI[name]);
  setValue('academyLanguage', code);
  setValue('dgLang', code);
  setValue('fruitLanguage', code);
}

function applyLanguage(name, { source = null, persist = true } = {}) {
  const safe = CODE_BY_LANG[name] ? name : 'Yorùbá';
  languageGuard = true;
  window.__idAppBridge?.setLang?.(safe);
  syncLanguageSelects(safe, source);
  if (persist) {
    try {
      localStorage.setItem(LANG_KEY, safe);
    } catch {
      /* ignore */
    }
  }
  languageGuard = false;
}

function bindLanguageSelects() {
  const bind = (id, mapper) => {
    const element = byId(id);
    if (!element) return;
    element.dataset.appLanguageBound = 'true';
    element.addEventListener('change', () => {
      if (languageGuard) return;
      const name = mapper(element.value);
      if (name) applyLanguage(name, { source: element });
    });
  };
  bind('studioLang', (value) => (CODE_BY_LANG[value] ? value : null));
  bind('aiLang', (value) => AI_TO_NAME[value] || null);
  bind('academyLanguage', (value) => CODE_LANGS[value] || null);
  bind('dgLang', (value) => CODE_LANGS[value] || null);
  bind('fruitLanguage', (value) => CODE_LANGS[value] || null);
  byId('appLanguage')?.addEventListener('change', (event) => {
    applyLanguage(event.target.value, { source: event.target });
  });
}

/* ------------------------------------------------------------------ */
/* Full-screen lesson and game modes                                   */
/* ------------------------------------------------------------------ */

function scheduleLessonFocus() {
  if (focusFrame) return;
  focusFrame = requestAnimationFrame(() => {
    focusFrame = 0;
    updateLessonFocus();
  });
}

function lessonViewOpen() {
  const learning = byId('learning');
  const lesson = learning?.querySelector('.panel.lesson');
  return Boolean(learning && !learning.classList.contains('hidden') && lesson && !lesson.classList.contains('hidden'));
}

function updateFocusProgress() {
  const stage = Number(window.__idAppBridge?.getStage?.() ?? 0);
  const bridgePercent = Number(window.__idAppBridge?.getStagePercent?.() ?? 0);
  const percent = bridgePercent > 0
    ? Math.min(100, Math.max(5, Math.round(bridgePercent)))
    : Math.min(100, Math.max(5, ((stage % 20) + 1) * 5));
  const bar = byId('lessonFocusProgress');
  if (bar) bar.style.width = `${percent}%`;
  byId('lessonFocusTrack')?.setAttribute('aria-valuenow', String(percent));
}

function updateFocusAction() {
  const button = byId('lessonFocusAction');
  if (!button) return;
  const answered = Boolean(window.__idAppBridge?.getAnswered?.());
  button.textContent = answered ? 'Continue' : 'Check answer';
  button.dataset.state = answered ? 'continue' : 'check';
}

function updateLessonFocus() {
  const open = lessonViewOpen();
  if (document.body.classList.contains('app-focus-mode') !== open) {
    document.body.classList.toggle('app-focus-mode', open);
  }
  if (!open) return;
  updateFocusProgress();
  updateFocusAction();
}

function detectGameId() {
  const title = byId('game-current-title')?.textContent.trim() || '';
  if (title && GAME_NAMES[title]) return GAME_NAMES[title];
  const pane = byId('codeLab')?.querySelector('.game-view-pane.game-active');
  const view = pane?.getAttribute('data-game-view');
  if (view === 'science' || view === 'fruit' || view === 'orbit' || view === 'seek') return view;
  return activeGameId || 'first';
}

function updateGameChrome() {
  const id = detectGameId();
  activeGameId = id;
  const index = Math.max(0, GAME_ORDER.indexOf(id));
  const percent = Math.round(((index + 1) / GAME_ORDER.length) * 100);
  const bar = byId('gameFocusProgress');
  if (bar) bar.style.width = `${percent}%`;
  byId('gameFocusTrack')?.setAttribute('aria-valuenow', String(percent));
  const action = byId('gameFocusAction');
  if (action) action.textContent = id === 'first' ? 'Run code' : 'Start';
}

function syncGameMode() {
  const playing = Boolean(byId('codeLab')?.classList.contains('code-playing'));
  if (document.body.classList.contains('app-game-mode') !== playing) {
    document.body.classList.toggle('app-game-mode', playing);
  }
  if (playing) updateGameChrome();
}

function runGamePrimary() {
  const id = detectGameId();
  if (id === 'first') {
    if (typeof window.runIdilewaCode === 'function') window.runIdilewaCode();
    byId('codeResult')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  if (id === 'fruit') {
    byId('fruitStart')?.click();
    window.setTimeout(() => {
      byId('fruitQuestion')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
    return;
  }
  if (id === 'science' || id === 'chefs') {
    const ready = byId('dgReady');
    const start = byId('dgStart');
    const visible = (element) => element && !element.hidden && !element.closest('[hidden]');
    if (visible(ready)) ready.click();
    else if (visible(start)) start.click();
    return;
  }
  const pane = byId('codeLab')?.querySelector('.game-view-pane.game-active');
  const frame = pane?.querySelector('iframe');
  try {
    const inside = frame?.contentDocument?.querySelector('#start, #play, [data-action="start"], .start-btn, .play-btn, .primary');
    inside?.click();
  } catch {
    /* cross-origin frames keep their own controls */
  }
}

function bindFocusControls() {
  byId('lessonClose')?.addEventListener('click', () => {
    const learning = byId('learning');
    const back = learning?.querySelector(':scope > button.secondary');
    if (back) back.click();
    else if (window.history.state?.idilewaLearningLesson) window.history.back();
  });
  byId('lessonPrev')?.addEventListener('click', () => {
    if (typeof window.move === 'function') window.move(-1);
  });
  byId('lessonFocusAction')?.addEventListener('click', () => {
    const answered = Boolean(window.__idAppBridge?.getAnswered?.());
    if (!answered) {
      byId('quiz')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    if (typeof window.completeAndNext === 'function') window.completeAndNext();
    scheduleLessonFocus();
  });
  byId('gameClose')?.addEventListener('click', () => {
    if (typeof window.closeCodeGame === 'function') window.closeCodeGame();
  });
  byId('gameFocusAction')?.addEventListener('click', runGamePrimary);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.body.classList.contains('app-game-mode')) {
      if (typeof window.closeCodeGame === 'function') window.closeCodeGame();
    } else if (document.body.classList.contains('app-focus-mode')) {
      byId('lessonClose')?.click();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Shared quiz, hearts, stats                                          */
/* ------------------------------------------------------------------ */

function bindStatsAndQuiz() {
  const overlay = byId('idilewaSharedQuiz');
  if (overlay) {
    const syncQuiz = () => {
      const open = overlay.getAttribute('aria-hidden') === 'false';
      if (open && !quizWasOpen) {
        stats.hearts = Math.max(0, stats.hearts - 1);
        saveStats();
        renderStats();
      }
      quizWasOpen = open;
    };
    new MutationObserver(syncQuiz).observe(overlay, { attributes: true, attributeFilter: ['aria-hidden'] });
    syncQuiz();
    byId('sharedContinue')?.addEventListener('click', () => {
      const feedback = byId('sharedFeedback')?.textContent || '';
      if (quizWasOpen && /Correct!/.test(feedback)) {
        stats.hearts = Math.min(5, stats.hearts + 1);
        stats.bonusPoints += 5;
        saveStats();
        renderStats();
      }
    });
  }
  byId('appHeartsBtn')?.addEventListener('click', () => {
    if (typeof window.idilewaOpenLanguageChallenge === 'function') {
      window.idilewaOpenLanguageChallenge('fruit');
    }
  });
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.type !== 'idilewa-game-complete') return;
    const fromFrame = [...document.querySelectorAll('iframe')].some((frame) => frame.contentWindow === event.source);
    if (!fromFrame) return;
    const score = Number(data.score);
    if (!Number.isFinite(score) || score <= 0) return;
    stats.bonusPoints += Math.min(500, Math.round(score));
    saveStats();
    renderStats();
  });
  const progressSummary = byId('progressSummary');
  if (progressSummary) {
    new MutationObserver(() => {
      refreshSideProgress();
      renderStats();
    }).observe(progressSummary, { childList: true, subtree: true });
  }
  window.addEventListener('storage', (event) => {
    if (event.key === 'idilewa-progress' || event.key === STATS_KEY) {
      refreshSideProgress();
      renderStats();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Wrapping existing public functions                                  */
/* ------------------------------------------------------------------ */

function wrapAfter(name, after) {
  const original = window[name];
  if (typeof original !== 'function') return;
  window[name] = function wrappedGlobal(...args) {
    const result = original.apply(this, args);
    after(result, args);
    return result;
  };
}

function wrapFunctions() {
  const baseGo = window.go;
  if (typeof baseGo === 'function') {
    window.go = function goWithShell(id, ...args) {
      const result = baseGo.apply(this, [id, ...args]);
      syncShell(id);
      return result;
    };
  }
  wrapAfter('answer', () => {
    renderStats();
    refreshSideProgress();
    updateFocusAction();
  });
  wrapAfter('completeAndNext', () => {
    renderStats();
    refreshSideProgress();
    scheduleLessonFocus();
  });
  wrapAfter('move', () => {
    updateFocusProgress();
    updateFocusAction();
  });
  wrapAfter('renderLesson', () => {
    scheduleLessonFocus();
    refreshSideProgress();
  });
  wrapAfter('renderProgress', () => {
    refreshSideProgress();
    renderStats();
  });

  const baseOpenGame = window.openCodeGame;
  if (typeof baseOpenGame === 'function') {
    window.openCodeGame = function openGameWithShell(id, ...args) {
      if (typeof id === 'string') activeGameId = id;
      const result = baseOpenGame.apply(this, [id, ...args]);
      syncGameMode();
      updateGameChrome();
      return result;
    };
  }
  const baseCloseGame = window.closeCodeGame;
  if (typeof baseCloseGame === 'function') {
    window.closeCodeGame = function closeGameWithShell(...args) {
      const result = baseCloseGame.apply(this, args);
      syncGameMode();
      return result;
    };
  }
}

/* ------------------------------------------------------------------ */
/* Events and observability                                            */
/* ------------------------------------------------------------------ */

function bindGlobalEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tabButton = target.closest('[data-app-tab]');
    if (tabButton) {
      event.preventDefault();
      const tab = tabButton.getAttribute('data-app-tab');
      if (tab && TAB_ROOTS[tab]) window.go(TAB_ROOTS[tab]);
      return;
    }
    const gotoButton = target.closest('[data-app-goto]');
    if (gotoButton) {
      event.preventDefault();
      const id = gotoButton.getAttribute('data-app-goto');
      if (id) window.go(id);
      return;
    }
    const footerButton = target.closest('[data-app-footer]');
    if (footerButton) {
      event.preventDefault();
      if (typeof window.openFooterInfo === 'function') window.openFooterInfo(footerButton.getAttribute('data-app-footer'));
      return;
    }
    const step = target.closest('.step');
    if (step) window.setTimeout(scheduleLessonFocus, 0);
    const audioButton = target.closest('#learning button, #studio button, #aiChat button');
    if (audioButton && /listen|slow|record|play|english/i.test(audioButton.textContent || '')) {
      audioButton.classList.add('is-playing');
      window.setTimeout(() => audioButton.classList.remove('is-playing'), 700);
    }
  });

  // Immediate press feedback for taps; the CSS :active rule stays as backup.
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pressed = target.closest('button, .card, .step, .quizChoice, .id-btn, .tutorCard, .game-directory-card, .idilewa-game-tile, .featureTile');
    if (!pressed) return;
    if (pressed.classList.contains('app-tab') || pressed.matches('.app-focus-close, .testNav, .testDots button, .tutorClose')) return;
    pressed.classList.add('is-pressed');
    const clear = () => {
      pressed.classList.remove('is-pressed');
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => pressed.removeEventListener(type, clear));
    };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => pressed.addEventListener(type, clear));
  }, { passive: true });

  const learning = byId('learning');
  if (learning) {
    new MutationObserver(scheduleLessonFocus).observe(learning, {
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden'],
      subtree: true,
      childList: true,
    });
  }
  const codeLab = byId('codeLab');
  if (codeLab) {
    new MutationObserver(syncGameMode).observe(codeLab, { attributes: true, attributeFilter: ['class'] });
    syncGameMode();
  }

  const desktopQuery = window.matchMedia('(min-width: 1100px)');
  const onBreakpoint = () => placeGuide();
  if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', onBreakpoint);
  else desktopQuery.addListener?.(onBreakpoint);

  window.addEventListener('popstate', () => window.setTimeout(scheduleLessonFocus, 0));
}

function placeGuide() {
  if (!guideNode) return;
  const mount = byId('appSidebarGuide');
  const codeLab = byId('codeLab');
  if (!mount || !codeLab) return;
  if (window.matchMedia('(min-width: 1100px)').matches) {
    if (guideNode.parentElement !== mount) mount.append(guideNode);
  } else if (guideNode.parentElement !== codeLab) {
    codeLab.insertBefore(guideNode, byId('all-coding-games') || codeLab.firstChild);
  }
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function initAppShell() {
  if (!document.body || document.body.dataset.appShell === 'ready') return;
  const main = byId('main');
  if (!main) return;

  document.body.dataset.appShell = 'ready';
  const html = document.documentElement;
  html.classList.remove('id-night');
  document.querySelectorAll('.id-tabbar').forEach((node) => node.remove());

  // Put Tutor and Learner Story sections inside the single main canvas so
  // view switching, padding and max-width work the same for every view.
  for (const id of ['tutors', 'testimonials']) {
    const section = byId(id);
    if (section && section.parentElement !== main) main.append(section);
    if (section) section.classList.add('hidden');
  }

  guideNode = document.querySelector('#codeLab .academy-intro.compact-intro');
  stats = loadStats();

  buildTopbar();
  buildRail();
  buildTabbar();
  buildSidebar();
  buildSubnav();
  buildProfilePanel();
  buildLessonChrome();
  buildGameChrome();
  const tabletStats = buildTabletStats();
  if (tabletStats) main.prepend(tabletStats);

  bindLanguageSelects();
  bindFocusControls();
  bindStatsAndQuiz();
  bindGlobalEvents();
  wrapFunctions();

  const storedLanguage = (() => {
    try {
      return localStorage.getItem(LANG_KEY);
    } catch {
      return null;
    }
  })();
  const initialLanguage = storedLanguage && CODE_BY_LANG[storedLanguage]
    ? storedLanguage
    : (window.__idAppBridge?.getLang?.() || 'Yorùbá');
  applyLanguage(initialLanguage, { persist: false });

  renderStats();
  refreshSideProgress();
  placeGuide();

  const restoredLesson = Boolean(window.history?.state?.idilewaLearningLesson);
  if (restoredLesson) {
    syncShell('learning');
    scheduleLessonFocus();
  } else {
    const view = new URLSearchParams(window.location.search).get('view');
    const viewElement = view ? byId(view) : null;
    const validView = view && (view === 'home' || (viewElement && viewElement.tagName === 'SECTION'));
    window.go(validView ? view : 'home');
  }
  syncGameMode();
  document.body.classList.add('app-ready');

  // ui-night.js may create its generic five-link tab bar after this module
  // on slow loads; keep the homepage shell as the only bottom navigation.
  const cleanNightChrome = () => {
    html.classList.remove('id-night');
    document.querySelectorAll('.id-tabbar').forEach((node) => node.remove());
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', cleanNightChrome, { once: true });
  }
  window.setTimeout(cleanNightChrome, 400);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppShell, { once: true });
} else {
  initAppShell();
}
