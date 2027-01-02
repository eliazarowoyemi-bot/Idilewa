import '../styles/phase1-system.css';
import '../styles/phase1-shell.css';
import '../styles/phase1-onboarding.css';
import '../styles/phase2-path-runner.css';
import '../styles/speech-scorecard.css';
import '../styles/phase3-playground-stories.css';
import '../styles/v5-media-motion.css';
import '../styles/phase2-funnel-info.css';
import '../styles/stat-popovers.css';
import { createSiteBrandMarkup } from './siteFooterMarkup.js';
import { initStatPopovers } from './statPopovers.js';
import { createAnimatedMascotMarkup, createLanguageEmblemSvg } from './mascotCompanion.js';
import { V5_ASSETS, v5Img } from './v5Assets.js';
import { isMuted, onMuteChange, playTapPop, toggleMute } from './uiSoundEffects.js';
import { initPhase2Learning } from './phase2LearningPath.js';
import { initPhase3Experience } from './phase3Experience.js';
import { initPhase2FunnelAndInfo } from './phase2InfoAndFunnel.js';
import { AUTH_STATE_CHANGED_EVENT, getCachedAuthUser } from './authState.js';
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
  more: '<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>',
  tutor: '<path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5 4V6Z"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5 5"/>',
  progress: '<path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-6"/>',
  flame: '<path d="M12 3c.6 3 4 4.3 4 8a4 4 0 0 1-8 0c0-2 1.3-3 2.2-4.6.9.8 1.5 1.7 1.8 2.5C12.6 7.2 12.2 5 12 3Z"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1L3.2 9.4l6.1-.9z"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7.5 4 4 0 0 1 19 10.5C19 15.6 12 20 12 20Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  leaf: '<path d="M12 21v-7"/><path d="M12 14c0-3.5 2.8-6.5 6.5-6.5C18.5 11 15.5 14 12 14Z"/><path d="M12 14c0-2.8-2.2-5.5-5.5-5.5C6.5 11.3 8.8 14 12 14Z"/>',
};

const TABS = [
  { id: 'learn', label: 'Learn', icon: 'learn' },
  { id: 'practise', label: 'Practice', icon: 'practise' },
  { id: 'code', label: 'Code Lab', icon: 'code' },
  { id: 'stories', label: 'Stories', icon: 'stories' },
  { id: 'more', label: 'More', icon: 'more' },
];

const DESKTOP_NAV = [
  { id: 'learning', label: 'Learn', icon: 'learn' },
  { id: 'studio', label: 'Translate & Listen', icon: 'practise' },
  { id: 'aiChat', label: 'AI conversation', icon: 'tutor', href: '/ai-conversation' },
  { id: 'tutor', label: 'Tutor', icon: 'people', href: '/tutor-signup' },
  { id: 'codeLab', label: 'Code Lab', icon: 'code' },
  { id: 'heritageLab', label: 'Heritage Stories', icon: 'stories' },
  { id: 'progress', label: 'My Progress', icon: 'progress' },
  { id: 'appMoreView', label: 'More', icon: 'more' },
];

const TAB_ROOTS = { learn: 'learning', code: 'codeLab', practise: 'studio', stories: 'heritageLab', more: 'appMoreView' };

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
  heritageLab: 'stories',
  testimonials: 'stories',
  progress: 'more',
  appMoreView: 'more',
  appAboutView: 'more',
  appFaqView: 'more',
  appPricingView: 'more',
};

const SUBVIEWS = {
  practise: [
    { id: 'studio', label: 'Translate & Listen' },
    { id: 'aiChat', label: 'AI conversation', href: '/ai-conversation' },
  ],
  stories: [
    { id: 'heritageLab', label: 'Heritage Stories' },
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
const LEARNER_ROLES = new Set(['child', 'adult']);

function signedInLearner() {
  try {
    const user = getCachedAuthUser();
    return user && user.id && LEARNER_ROLES.has(String(user.role || '').toLowerCase()) ? user : null;
  } catch {
    return null;
  }
}

function learnerScopedKey(key) {
  const learner = signedInLearner();
  return learner?.id ? `${key}:${learner.id}` : `${key}:guest`;
}

// Tell route wrappers (standaloneAppRoutes) that in-page tabs own navigation.
window.__idAppShell = true;
document.body?.classList.add('id-app');
// Progress starts locked until the cached session proves a child or adult learner.
document.body?.classList.add('app-learner-locked');

let currentTab = 'learn';
let currentView = 'home';
let activeGameId = null;
let languageGuard = false;
let quizWasOpen = false;
const MAX_HEARTS = 99;
const HEART_STEP = 2;
let stats = { streak: 1, lastDay: '', hearts: 5, bonusPoints: 0, activeDays: [], bestStreak: 1, heartsEarned: 5 };
const MAX_ACTIVE_DAYS = 120;
let focusFrame = 0;
let phase2Api = null;
let phase3Api = null;
let funnelApi = null;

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

function cleanActiveDays(value, today) {
  const list = Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item))
    : [];
  list.push(today);
  return [...new Set(list)].sort().slice(-MAX_ACTIVE_DAYS);
}

function weekStartDate(date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - offset);
  return start;
}

function monthStamp(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getProgressData() {
  if (!signedInLearner()) return {};
  try {
    return JSON.parse(localStorage.getItem(learnerScopedKey('idilewa-progress')) || '{}') || {};
  } catch {
    return {};
  }
}

function completedStageCount() {
  const data = getProgressData();
  return Object.values(data).reduce((total, list) => (
    total + (Array.isArray(list) ? list.filter((value) => Number.isInteger(value) && value >= 0).length : 0)
  ), 0);
}

function loadStats() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(learnerScopedKey(STATS_KEY)) || '{}') || {};
  } catch {
    saved = {};
  }
  const today = dayStamp();
  let streak = Number.isFinite(Number(saved.streak)) && Number(saved.streak) > 0 ? Math.round(Number(saved.streak)) : 1;
  if (saved.lastDay && saved.lastDay !== today) {
    streak = saved.lastDay === yesterdayStamp() ? streak + 1 : 1;
  }
  const hearts = Number.isFinite(Number(saved.hearts)) ? Math.min(MAX_HEARTS, Math.max(0, Math.round(Number(saved.hearts)))) : 5;
  const next = {
    streak,
    lastDay: today,
    hearts,
    bonusPoints: Number.isFinite(Number(saved.bonusPoints)) ? Math.max(0, Math.round(Number(saved.bonusPoints))) : 0,
    activeDays: cleanActiveDays(saved.activeDays, today),
    bestStreak: Math.max(
      Number.isFinite(Number(saved.bestStreak)) ? Math.round(Number(saved.bestStreak)) : 0,
      streak,
    ),
    heartsEarned: Number.isFinite(Number(saved.heartsEarned))
      ? Math.max(0, Math.round(Number(saved.heartsEarned)))
      : hearts,
  };
  try {
    localStorage.setItem(learnerScopedKey(STATS_KEY), JSON.stringify(next));
  } catch {
    /* storage can be unavailable in private mode */
  }
  return next;
}

function saveStats() {
  try {
    localStorage.setItem(learnerScopedKey(STATS_KEY), JSON.stringify(stats));
  } catch {
    /* ignore */
  }
}

function totalPoints() {
  return completedStageCount() * 10 + stats.bonusPoints;
}

function activeDayList() {
  const list = Array.isArray(stats.activeDays) ? stats.activeDays.slice() : [];
  const today = dayStamp();
  if (!list.includes(today)) list.push(today);
  return list;
}

function daysActiveThisWeek(activeDays) {
  const set = new Set(activeDays);
  const start = weekStartDate();
  let count = 0;
  for (let i = 0; i < 7; i += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    if (set.has(dayStamp(day))) count += 1;
  }
  return count;
}

function weeklyStreakCount(activeDays) {
  const set = new Set(activeDays);
  const cursor = weekStartDate();
  let weeks = 0;
  while (weeks < 60) {
    let found = false;
    for (let i = 0; i < 7; i += 1) {
      const day = new Date(cursor);
      day.setDate(cursor.getDate() + i);
      if (set.has(dayStamp(day))) {
        found = true;
        break;
      }
    }
    if (!found) break;
    weeks += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return weeks;
}

function monthlyStreakCount(activeDays) {
  const months = new Set(activeDays.map((stamp) => stamp.slice(0, 7)));
  const cursor = new Date();
  cursor.setDate(1);
  let count = 0;
  while (count < 60) {
    if (!months.has(monthStamp(cursor))) break;
    count += 1;
    cursor.setMonth(cursor.getMonth() - 1);
  }
  return count;
}

function stageCountsByLanguage() {
  const data = getProgressData();
  const counts = {};
  Object.entries(data).forEach(([key, list]) => {
    if (!Array.isArray(list)) return;
    const count = list.filter((value) => Number.isInteger(value) && value >= 0).length;
    if (!count) return;
    const lang = String(key).split('|')[0].trim() || 'Yorùbá';
    counts[lang] = (counts[lang] || 0) + count;
  });
  return counts;
}

function buildStatPanel(kind) {
  const plural = (count, word) => `${count} ${count === 1 ? word : `${word}s`}`;
  if (kind === 'streak') {
    const streak = Math.max(1, Number(stats.streak) || 1);
    const activeDays = activeDayList();
    const weekDays = daysActiveThisWeek(activeDays);
    const weekStreak = Math.max(1, weeklyStreakCount(activeDays));
    const monthStreak = Math.max(1, monthlyStreakCount(activeDays));
    const best = Math.max(streak, Number(stats.bestStreak) || 0);
    const blurb = streak >= 7
      ? 'A full week on fire! You are unstoppable. 🔥'
      : streak >= 3
        ? 'You are on a roll. Keep the flame alive!'
        : 'One day at a time. Come back tomorrow to grow your flame.';
    return {
      tone: 'streak',
      emoji: '🔥',
      title: 'Day streak',
      value: String(streak),
      unit: streak === 1 ? 'day in a row' : 'days in a row',
      blurb,
      rows: [
        { emoji: '🔥', label: 'Daily streak', value: plural(streak, 'day') },
        { emoji: '📅', label: 'Weekly streak', value: plural(weekStreak, 'week') },
        { emoji: '🗓️', label: 'Monthly streak', value: plural(monthStreak, 'month') },
        { emoji: '🏆', label: 'Best streak', value: plural(best, 'day') },
      ],
      meter: { label: 'This week', value: weekDays, max: 7, note: `${weekDays} of 7 days` },
    };
  }
  if (kind === 'xp') {
    const points = totalPoints();
    const stages = completedStageCount();
    const stageXp = stages * 10;
    const bonusXp = Math.max(0, Number(stats.bonusPoints) || 0);
    const nextMilestone = (Math.floor(points / 100) + 1) * 100;
    const insideMilestone = points % 100;
    const toNext = Math.max(1, nextMilestone - points);
    const blurb = points <= 0
      ? 'Finish one stage to light up your XP star. ⭐'
      : `You are ${toNext} XP from ${nextMilestone} XP. Keep the star shining!`;
    return {
      tone: 'xp',
      emoji: '⭐',
      title: 'Total XP',
      value: String(points),
      unit: 'XP earned',
      blurb,
      rows: [
        { emoji: '🗺️', label: 'From stages', value: `${stageXp} XP` },
        { emoji: '🎁', label: 'Bonus XP', value: `${bonusXp} XP` },
        { emoji: '✅', label: 'Stages finished', value: String(stages) },
      ],
      meter: { label: 'Next badge', value: insideMilestone, max: 100, note: `${insideMilestone} / 100 XP` },
    };
  }
  if (kind === 'stages') {
    const lang = window.__idAppBridge?.getLang?.() || byId('appLanguage')?.value || 'Yorùbá';
    const langName = lang === 'Swahili' ? 'Kiswahili' : lang;
    const counts = stageCountsByLanguage();
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const current = counts[lang] || 0;
    const breakdown = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({
        emoji: '🗺️',
        label: name === 'Swahili' ? 'Kiswahili' : name,
        value: plural(count, 'stage'),
      }));
    if (Object.keys(counts).length > 1) {
      breakdown.push({ emoji: '🌍', label: 'All languages', value: plural(total, 'stage') });
    }
    const cupProgress = current > 0 && current % 5 === 0 ? 5 : current % 5;
    return {
      tone: 'stages',
      emoji: '🗺️',
      title: `${langName} stages`,
      value: String(current),
      unit: current === 1 ? 'stage done' : 'stages done',
      blurb: current > 0
        ? `You have opened ${plural(current, 'stage')} on the ${langName} path. The road never ends!`
        : `Start Stage 1 on the ${langName} path. Every stage is a new world.`,
      rows: breakdown,
      meter: { label: 'Next cup', value: cupProgress, max: 5, note: `${cupProgress} of 5 stages` },
    };
  }
  if (kind === 'hearts') {
    const hearts = Math.max(0, Math.min(MAX_HEARTS, Number(stats.hearts) || 0));
    const earned = Math.max(hearts, Number(stats.heartsEarned) || 0);
    const room = Math.max(0, MAX_HEARTS - hearts);
    const blurb = hearts <= 2
      ? 'Hearts are low. A correct quiz answer gives 2 hearts back.'
      : 'Your hearts look healthy. Try a quiz and keep them full!';
    return {
      tone: 'hearts',
      emoji: hearts > 0 ? '❤️' : '💔',
      title: 'Hearts',
      value: String(hearts),
      unit: hearts === 1 ? 'heart left' : 'hearts left',
      blurb,
      rows: [
        { emoji: '💖', label: 'Hearts earned', value: String(earned) },
        { emoji: '🔋', label: 'Heart space left', value: room > 0 ? plural(room, 'heart') : 'Full tank' },
        { emoji: '🎯', label: 'Quiz reward', value: '+2 hearts' },
      ],
      meter: { label: 'Heart tank', value: hearts, max: MAX_HEARTS, note: `${hearts} / ${MAX_HEARTS}` },
      cta: { label: 'Play a quiz for hearts', action: 'hearts-quiz' },
    };
  }
  return null;
}

function renderStats() {
  const values = { streak: stats.streak, points: totalPoints(), hearts: stats.hearts };
  document.querySelectorAll('[data-mirror]').forEach((element) => {
    const key = element.getAttribute('data-mirror');
    if (key in values) element.textContent = String(values[key]);
  });
  const heartsButton = byId('appHeartsBtn');
  if (heartsButton) heartsButton.setAttribute('aria-label', `Hearts: ${stats.hearts}. Show heart details`);
  refreshDailyQuest();
  phase3Api?.refreshArena?.();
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
    <button type="button" class="app-stat" data-stat-pop="streak" aria-label="Day streak" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">🔥</span><span class="app-stat__value" data-mirror="streak">1</span></button>
    <button type="button" class="app-stat" data-stat-pop="xp" aria-label="Total XP" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">⭐</span><span class="app-stat__value" data-mirror="points">0</span></button>
    <button type="button" class="app-stat app-stat--heart" id="appHeartsBtn" data-stat-pop="hearts" aria-label="Hearts" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">❤️</span><span class="app-stat__value" data-mirror="hearts">5</span></button>
  `;
}

function readDailyGoalMinutes() {
  try {
    const prefs = JSON.parse(localStorage.getItem('idilewa-onboarding-preferences') || '{}') || {};
    const m = Number(prefs.dailyGoalMinutes);
    return Number.isFinite(m) && m >= 5 ? m : 10;
  } catch {
    return 10;
  }
}

function refreshDailyQuest() {
  const goalMinutes = readDailyGoalMinutes();
  const points = totalPoints();
  const targetPoints = goalMinutes * 5;
  const ratio = Math.min(1, Math.max(0.06, points / targetPoints));
  const fill = byId('p1QuestFill');
  const label = byId('p1QuestLabel');
  const goalChip = byId('p1QuestGoal');
  if (fill) fill.style.setProperty('--p1-progress', String(ratio));
  if (label) label.textContent = `${Math.min(points, targetPoints)} / ${targetPoints} XP`;
  if (goalChip) goalChip.textContent = `${goalMinutes} min`;
  const railFlag = byId('p1TopFlag');
  const sideFlag = byId('p1SideFlag');
  const currentLang = window.__idAppBridge?.getLang?.() || byId('appLanguage')?.value || 'Yorùbá';
  const code = CODE_BY_LANG[currentLang] || 'yo';
  const emblem = createLanguageEmblemSvg(code);
  if (railFlag) railFlag.innerHTML = emblem;
  if (sideFlag) sideFlag.innerHTML = emblem;
}

function sfxButtonMarkup() {
  const m = isMuted();
  return `<button type="button" class="p1-sfx-btn" data-p1-sfx-toggle aria-pressed="${m ? 'true' : 'false'}" aria-label="${m ? 'Unmute sound effects' : 'Mute sound effects'}" title="${m ? 'Sound off' : 'Sound on'}">${m ? '🔇' : '🔊'}</button>`;
}

function syncSfxButtons() {
  const m = isMuted();
  document.querySelectorAll('[data-p1-sfx-toggle]').forEach((btn) => {
    btn.setAttribute('aria-pressed', m ? 'true' : 'false');
    btn.setAttribute('aria-label', m ? 'Unmute sound effects' : 'Mute sound effects');
    btn.setAttribute('title', m ? 'Sound off' : 'Sound on');
    btn.textContent = m ? '🔇' : '🔊';
  });
}

function ensureGoogleFonts() {
  if (document.getElementById('p1GoogleFonts')) return;
  const link = document.createElement('link');
  link.id = 'p1GoogleFonts';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Nunito:wght@600;700;800;900&display=swap';
  document.head.append(link);
}

function buildTopbar() {
  if (byId('appTopbar')) return;
  const topbar = document.createElement('header');
  topbar.id = 'appTopbar';
  topbar.className = 'app-topbar';
  topbar.innerHTML = `
    <div class="app-topbar__inner">
      <label class="app-lang" for="appLanguage">
        <span class="app-lang__flag" id="p1TopFlag" aria-hidden="true">${createLanguageEmblemSvg('yo')}</span>
        <span class="app-lang__label">Language</span>
        <select id="appLanguage" aria-label="Active language">
          <option value="Yorùbá">Yorùbá</option>
          <option value="Igbo">Igbo</option>
          <option value="Hausa">Hausa</option>
          <option value="Swahili">Kiswahili</option>
        </select>
      </label>
      <div class="app-stats" role="group" aria-label="Your learning stats">${statMirrorMarkup()}${sfxButtonMarkup()}</div>
    </div>`;
  document.body.prepend(topbar);
  // Keep one real heart button with the appHeartsBtn id.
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
    <a class="app-rail__brand" href="/" aria-label="Ìdíléwa home">${createSiteBrandMarkup()}</a>
    <nav class="app-rail__nav" aria-label="Main sections">
      ${DESKTOP_NAV.map((item) => (item.href
        ? `<a class="app-tab app-rail__tab" href="${item.href}" data-app-nav="${item.id}"><span class="app-tab__icon">${svg(item.icon)}</span><span class="app-tab__label">${item.label}</span></a>`
        : `<button type="button" class="app-tab app-rail__tab" data-app-nav="${item.id}" data-app-goto="${item.id}"><span class="app-tab__icon">${svg(item.icon)}</span><span class="app-tab__label">${item.label}</span></button>`)).join('')}
    </nav>
    <div class="app-rail__foot">
      <a class="app-btn app-btn--ghost" href="/login">Sign in</a>
      <a class="app-btn app-btn--primary" href="/onboarding.html#/onboarding/welcome" data-p2-open-funnel="landing">Get started</a>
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

function buildMoreView() {
  if (byId('appMoreView')) return;
  const main = byId('main');
  if (!main) return;
  const sec = document.createElement('section');
  sec.id = 'appMoreView';
  sec.className = 'hidden p1-more-view';
  sec.setAttribute('aria-label', 'More sections and settings');
  sec.innerHTML = `
    <div class="p1-more-head">
      <h1>More</h1>
      ${sfxButtonMarkup()}
    </div>
    <div class="p1-more-grid">
      <a class="p1-more-card" href="/courses"><span class="p1-more-card__art">${v5Img('discover', { decorative: true, sizes: '320px' })}</span><strong>Courses</strong><span>Explore programmes</span></a>
      <button type="button" class="p1-more-card" data-app-goto="progress"><span class="p1-more-card__art">${v5Img('learner', { decorative: true, sizes: '320px' })}</span><strong>My Progress</strong><span>XP, streaks &amp; saved words</span></button>
      <a class="p1-more-card" href="/tutor-signup"><span class="p1-more-card__art">${v5Img('tutorMarket', { decorative: true, sizes: '320px' })}</span><strong>Tutor</strong><span>Teach with Ìdíléwa</span></a>
      <a class="p1-more-card" href="/ai-conversation"><span class="p1-more-card__art">${v5Img('conversation', { decorative: true, sizes: '320px' })}</span><strong>AI conversation</strong><span>Speak and chat with your AI guide</span></a>
      <a class="p1-more-card" href="/heritage-library"><span class="p1-more-card__art">${v5Img('heritage', { decorative: true, sizes: '320px' })}</span><strong>Heritage Library</strong><span>Stories, wisdom &amp; culture</span></a>
      <button type="button" class="p1-more-card" data-app-goto="testimonials"><span class="p1-more-card__art">${v5Img('presentation', { decorative: true, sizes: '320px' })}</span><strong>Learner Stories</strong><span>Tọ́yìn, Túndé, Zainab, Amina</span></button>
      <button type="button" class="p1-more-card" data-app-goto="appAboutView"><span class="p1-more-card__art">${v5Img('about', { decorative: true, sizes: '320px' })}</span><strong>About Ìdíléwa</strong><span>Our mission &amp; heritage</span></button>
      <button type="button" class="p1-more-card" data-app-goto="appFaqView"><span class="p1-more-card__art">${v5Img('faq', { decorative: true, sizes: '320px' })}</span><strong>FAQ</strong><span>Common learner questions</span></button>
      <button type="button" class="p1-more-card" data-app-goto="appPricingView"><span class="p1-more-card__art">${v5Img('pricing', { decorative: true, sizes: '320px' })}</span><strong>Pricing</strong><span>Plans &amp; family access</span></button>
      <a class="p1-more-card" href="/creative-studio.html"><span class="p1-more-card__art">${v5Img('creative', { decorative: true, sizes: '320px' })}</span><strong>Creative Studio</strong><span>Remix &amp; build projects</span></a>
      <button type="button" class="p1-more-card" data-p2-open-funnel="landing"><span class="p1-more-card__art">${v5Img('roleExplore', { decorative: true, sizes: '320px' })}</span><strong>Welcome Tour</strong><span>Replay setup &amp; daily goal</span></button>
    </div>`;
  main.append(sec);
}

function buildSidebar() {
  if (byId('appSidebar')) return;
  const sidebar = document.createElement('aside');
  sidebar.id = 'appSidebar';
  sidebar.className = 'app-sidebar';
  sidebar.setAttribute('aria-label', 'Learning summary');
  sidebar.innerHTML = `
    <section class="app-side-card app-side-stats-bar" aria-label="Your stats">
      <span class="app-lang__flag" id="p1SideFlag" aria-hidden="true">${createLanguageEmblemSvg('yo')}</span>
      <button type="button" class="app-stat" data-stat-pop="streak" aria-label="Day streak" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">🔥</span><span class="app-stat__value" data-mirror="streak">1</span></button>
      <button type="button" class="app-stat" data-stat-pop="xp" aria-label="Total XP" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">⭐</span><span class="app-stat__value" data-mirror="points">0</span></button>
      <button type="button" class="app-stat app-stat--heart" data-stat-pop="hearts" aria-label="Hearts" aria-haspopup="dialog" aria-expanded="false"><span class="app-stat__emoji" aria-hidden="true">❤️</span><span class="app-stat__value" data-mirror="hearts">5</span></button>
      ${sfxButtonMarkup()}
    </section>
    <section class="app-side-card" aria-label="Daily XP Quest">
      <div class="app-side-head"><h2>Daily XP Quest</h2><span class="app-side-chip" id="p1QuestGoal">${readDailyGoalMinutes()} min</span></div>
      <div class="p1-quest-row">
        <div class="p1-quest-meta"><strong>Earn daily XP</strong><span id="p1QuestLabel">0 / ${readDailyGoalMinutes() * 5} XP</span></div>
        <div class="p1-progress-track" role="progressbar" aria-label="Daily quest progress"><span class="p1-progress-fill" id="p1QuestFill" style="--p1-progress:0.08"></span></div>
      </div>
    </section>
    <section class="app-side-card p1-tutor-card" aria-label="AI conversation">
      ${createAnimatedMascotMarkup({
        id: 'p1RailMascot',
        src: V5_ASSETS.conversation.sm,
        state: 'idle',
        size: 'sm',
        message: 'Ask the AI guide about tones, proverbs, or code!',
      })}
      <a class="app-btn app-btn--primary" href="/ai-conversation">Start an AI conversation</a>
    </section>
    <section class="app-side-card" aria-label="Tutor">
      <div class="app-side-head"><h2>Tutor</h2></div>
      <div class="p1-rail-art">${v5Img('tutorMarket', { alt: 'A tutor teaching a learner', sizes: '320px' })}</div>
      <a class="app-btn app-btn--soft" href="/tutor-signup">Become a Tutor</a>
    </section>
    <section class="app-side-card app-side-progress-card" aria-label="My progress">
      <div class="app-side-head"><h2>My Progress</h2><span class="app-side-chip" id="appSidePercent">0 stages</span></div>
      <div id="appSideProgress"></div>
      <button type="button" class="app-btn app-btn--soft" data-app-goto="progress">View progress</button>
    </section>
    <section class="app-side-card app-side-promo" aria-label="Play and Create">
      <h2>Play &amp; Create</h2>
      <p>Code, play and remix games in your language.</p>
      <button type="button" class="app-btn app-btn--soft" data-app-tab="code">Open Code</button>
    </section>`;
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
  bar.querySelectorAll('button.app-stat').forEach((button) => {
    // Only the top bar owns the interactive buttons; tablets keep the same
    // popover triggers as keyboard-accessible spans.
    const span = document.createElement('span');
    span.className = button.className;
    span.innerHTML = button.innerHTML;
    span.setAttribute('role', 'button');
    span.setAttribute('tabindex', '0');
    span.setAttribute('aria-haspopup', 'dialog');
    span.setAttribute('aria-expanded', 'false');
    const kind = button.getAttribute('data-stat-pop');
    if (kind) span.setAttribute('data-stat-pop', kind);
    const label = button.getAttribute('aria-label');
    if (label) span.setAttribute('aria-label', label);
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
        <button type="button" data-app-goto="appAboutView">About Us</button>
        <button type="button" data-app-goto="appFaqView">FAQ</button>
        <button type="button" data-app-goto="appPricingView">Pricing</button>
        <a href="/creative-studio.html">Creative Studio</a>
        <a href="/development-center.html">Development Centre</a>
      </nav>
    </div>`;
  progress.append(panel);
}

function buildLearnerGate() {
  if (byId('appLearnerGate')) return;
  const main = byId('main');
  if (!main) return;
  const gate = document.createElement('section');
  gate.id = 'appLearnerGate';
  gate.className = 'app-learner-gate hidden';
  gate.setAttribute('aria-labelledby', 'appLearnerGateTitle');
  gate.innerHTML = `
    <div class="app-learner-gate__card">
      <p class="app-learner-gate__eyebrow">Private learner progress</p>
      <h1 id="appLearnerGateTitle">Sign in to see your progress</h1>
      <p>Your stages, streak, XP and saved words appear only after a child learner signs in.</p>
      <div class="app-learner-gate__actions">
        <a class="app-btn app-btn--primary" href="/learner-login.html">Sign in as a learner</a>
        <a class="app-btn app-btn--ghost" href="/journey?role=child&amp;mode=signin">Create an account</a>
      </div>
      <p class="app-learner-gate__note">Parents and tutors can open their own dashboard from the account menu.</p>
    </div>`;
  main.prepend(gate);
}

function applyLearnerGate() {
  const locked = !signedInLearner();
  document.body.classList.toggle('app-learner-locked', locked);
  const gate = byId('appLearnerGate');
  if (!gate) return;
  const show = locked && (currentView === 'learning' || currentView === 'progress');
  gate.classList.toggle('hidden', !show);
  if (show) {
    byId('learning')?.classList.add('hidden');
    byId('progress')?.classList.add('hidden');
  }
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
  nav.innerHTML = views.map((view) => (view.href
    ? `<a class="app-subtab" href="${view.href}">${view.label}</a>`
    : `<button type="button" class="app-subtab${view.id === currentId ? ' is-active' : ''}" data-app-goto="${view.id}"${view.id === currentId ? ' aria-current="page"' : ''}>${view.label}</button>`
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
  currentView = normalized;
  const tab = SECTION_TAB[normalized] || currentTab || 'learn';
  currentTab = tab;
  document.body.dataset.tab = tab;
  document.querySelectorAll('[data-app-tab]').forEach((button) => {
    const active = button.getAttribute('data-app-tab') === tab;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-app-nav]').forEach((button) => {
    const navId = button.getAttribute('data-app-nav');
    const active = navId === normalized || (normalized === 'home' && navId === 'learning') || (normalized === 'academy' && navId === 'learning');
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  syncSubnav(tab, normalized);
  syncLanguageFromState();
  refreshSideProgress();
  renderStats();
  markRevealed(id === 'discoveryGames' ? 'codeLab' : id);
  applyLearnerGate();
  if (normalized === 'learning') {
    phase2Api?.refreshPath?.();
    scheduleLessonFocus();
  } else if (normalized === 'progress') {
    phase2Api?.refreshProgress?.();
  } else if (normalized === 'studio') {
    phase2Api?.refreshStudio?.();
  }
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
  refreshDailyQuest();
  phase2Api?.refreshPath?.();
  phase2Api?.refreshStudio?.();
  phase2Api?.refreshProgress?.();
  phase3Api?.refreshArena?.();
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
    if (phase2Api?.isRunnerOpen?.()) return;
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
        stats.hearts = Math.max(0, stats.hearts - HEART_STEP);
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
        const before = stats.hearts;
        stats.hearts = Math.min(MAX_HEARTS, stats.hearts + HEART_STEP);
        stats.heartsEarned = (stats.heartsEarned || 0) + (stats.hearts - before);
        stats.bonusPoints += 5;
        saveStats();
        renderStats();
      }
    });
  }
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
    if (target.closest('[data-p1-sfx-toggle]')) {
      event.preventDefault();
      toggleMute();
      return;
    }
    const tabButton = target.closest('[data-app-tab]');
    if (tabButton) {
      event.preventDefault();
      playTapPop();
      const tab = tabButton.getAttribute('data-app-tab');
      if (tab && TAB_ROOTS[tab]) window.go(TAB_ROOTS[tab]);
      return;
    }
    const gotoButton = target.closest('[data-app-goto]');
    if (gotoButton) {
      event.preventDefault();
      playTapPop();
      const id = gotoButton.getAttribute('data-app-goto');
      if (id) window.go(id);
      return;
    }
    const openFunnelBtn = target.closest('[data-p2-open-funnel]');
    if (openFunnelBtn) {
      event.preventDefault();
      playTapPop();
      const step = openFunnelBtn.getAttribute('data-p2-open-funnel') || 'landing';
      funnelApi?.openFunnel?.(step);
      return;
    }
    const footerButton = target.closest('[data-app-footer]');
    if (footerButton) {
      event.preventDefault();
      const key = footerButton.getAttribute('data-app-footer');
      if (key === 'faq') window.go('appFaqView');
      else if (key === 'pricing') window.go('appPricingView');
      else if (key === 'about') window.go('appAboutView');
      else if (typeof window.openFooterInfo === 'function') window.openFooterInfo(key);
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
    const pressed = target.closest('button, .card, .step, .quizChoice, .id-btn, .game-directory-card, .idilewa-game-tile, .featureTile');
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

  window.addEventListener('popstate', () => window.setTimeout(scheduleLessonFocus, 0));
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

  // Put the Learner Story section inside the single main canvas so view
  // switching, padding and max-width work the same for every view.
  for (const id of ['testimonials']) {
    const section = byId(id);
    if (section && section.parentElement !== main) main.append(section);
    if (section) section.classList.add('hidden');
  }

  stats = loadStats();

  ensureGoogleFonts();
  onMuteChange(syncSfxButtons);
  buildTopbar();
  buildRail();
  buildTabbar();
  buildMoreView();
  buildSidebar();
  buildSubnav();
  buildProfilePanel();
  buildLearnerGate();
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

  initStatPopovers({
    buildPanel: buildStatPanel,
    onAction: (action) => {
      if (action === 'hearts-quiz' && typeof window.idilewaOpenLanguageChallenge === 'function') {
        window.idilewaOpenLanguageChallenge('fruit');
      }
    },
  });

  phase2Api = initPhase2Learning({
    getLang: () => window.__idAppBridge?.getLang?.() || byId('appLanguage')?.value || 'Yorùbá',
    getHearts: () => stats.hearts,
    getStreak: () => stats.streak,
    getPoints: () => totalPoints(),
    loseHeart: () => {
      stats.hearts = Math.max(0, stats.hearts - HEART_STEP);
      saveStats();
      renderStats();
      return stats.hearts;
    },
    addHearts: (amount = HEART_STEP) => {
      const step = Number(amount);
      if (!Number.isFinite(step) || step <= 0) return stats.hearts;
      const before = stats.hearts;
      stats.hearts = Math.min(MAX_HEARTS, stats.hearts + Math.round(step));
      stats.heartsEarned = (stats.heartsEarned || 0) + (stats.hearts - before);
      saveStats();
      renderStats();
      return stats.hearts;
    },
    addBonusXp: (xp) => {
      const amount = Number(xp);
      if (!Number.isFinite(amount) || amount <= 0) return;
      stats.bonusPoints += Math.round(amount);
      saveStats();
      renderStats();
    },
    refreshAll: () => {
      renderStats();
      refreshSideProgress();
      phase2Api?.refreshProgress?.();
      if (typeof window.renderProgress === 'function') window.renderProgress();
    },
  });

  phase3Api = initPhase3Experience({
    getLang: () => window.__idAppBridge?.getLang?.() || byId('appLanguage')?.value || 'Yorùbá',
    getPoints: () => totalPoints(),
    getStreak: () => stats.streak,
    addBonusXp: (xp) => {
      const amount = Number(xp);
      if (!Number.isFinite(amount) || amount <= 0) return;
      stats.bonusPoints += Math.round(amount);
      saveStats();
      renderStats();
    },
  });

  funnelApi = initPhase2FunnelAndInfo({
    onSelectLanguage: (langName) => {
      if (langName && CODE_BY_LANG[langName]) applyLanguage(langName);
    },
    onOpenView: (id) => {
      if (id && byId(id)) window.go(id);
    },
    onStartStageOne: (langName) => {
      if (langName && CODE_BY_LANG[langName]) applyLanguage(langName);
      window.go('learning');
      refreshDailyQuest();
      window.setTimeout(() => {
        phase2Api?.openLesson?.(0);
      }, 60);
    },
  });

  const searchParams = new URLSearchParams(window.location.search);
  const startStageParam = searchParams.get('startStage');
  const viewParam = searchParams.get('view');
  const restoredLesson = Boolean(window.history?.state?.idilewaLearningLesson);
  const onboardingComplete = (() => {
    try {
      return localStorage.getItem('idilewa_onboarding_complete') === 'true';
    } catch {
      return false;
    }
  })();

  if (restoredLesson) {
    syncShell('learning');
    scheduleLessonFocus();
  } else if (startStageParam === '1') {
    try {
      localStorage.setItem('idilewa_onboarding_complete', 'true');
    } catch {
      /* ignore */
    }
    window.go('learning');
    refreshDailyQuest();
    window.setTimeout(() => {
      phase2Api?.openLesson?.(0);
    }, 120);
  } else {
    const viewElement = viewParam ? byId(viewParam) : null;
    const validView = viewParam && (viewElement && viewElement.tagName === 'SECTION');
    window.go(validView ? viewParam : 'learning');
    if (!onboardingComplete && !viewParam) {
      funnelApi.openFunnel('landing');
    }
  }
  let lastLearnerId = signedInLearner()?.id || '';
  window.addEventListener(AUTH_STATE_CHANGED_EVENT, () => {
    // The sign-in dialog sends a successful account to its dashboard itself.
    // Reloading the homepage here re-painted the public footer for a moment
    // before that navigation won the race.
    if (document.querySelector('dialog.id-auth-dialog[open]')
      || document.documentElement.classList.contains('auth-redirecting')
      || window.__idilewaAuthRedirecting) return;
    const nextLearnerId = signedInLearner()?.id || '';
    if (nextLearnerId === lastLearnerId) return;
    lastLearnerId = nextLearnerId;
    window.location.reload();
  });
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
