import { gsap } from 'gsap';
import {
  getCurrentUser,
  getUserProgress,
  isSupabaseConfigured,
  restoreAuthSession,
  signOut as signOutAccount,
  signUp,
  updateUserProfile,
} from './supabaseClient.js';
import {
  createAnimatedMascotMarkup,
  createLanguageEmblemSvg,
  setAnimatedMascotState,
} from './mascotCompanion.js';
import { V5_ASSETS, resolveLegacyAsset } from './v5Assets.js';
import { playCelebrateFanfare, playTapPop } from './uiSoundEffects.js';

const ONBOARDING_KEY = 'idilewa_onboarding_complete';
const ONBOARDING_PREFS_KEY = 'idilewa-onboarding-preferences';
const APP_LANG_KEY = 'idilewa-app-language';
const SITE_LANG_KEY = 'idilewa-site-language';
const INTRO_SEEN_KEY = 'idilewa_intro_seen';
const ROLE_KEY = 'idilewa_selected_role';

const WIZARD_LANGUAGES = [
  { code: 'yo', appName: 'Yorùbá', label: 'Yorùbá', greeting: 'Ẹ Káàbọ̀!', speechLang: 'yo-NG', note: 'Àṣà, oríkì & òwe' },
  { code: 'ig', appName: 'Igbo', label: 'Igbo', greeting: 'Nnọọ!', speechLang: 'ig-NG', note: 'Asụsụ na omenala' },
  { code: 'ha', appName: 'Hausa', label: 'Hausa', greeting: 'Barka Da Zuwa!', speechLang: 'ha-NG', note: 'Harshe da al’ada' },
  { code: 'sw', appName: 'Swahili', label: 'Kiswahili', greeting: 'Karibu!', speechLang: 'sw-KE', note: 'Lugha na utamaduni' },
];

const SITE_LANG_COPY = {
  en: {
    siteLangLabel: 'Site language',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Master Yorùbá, Igbo, Hausa, And Kiswahili Through Daily Bite-Sized Lessons, Stories, And Interactive Code.',
    mascotWelcome: 'Ẹ Káàbọ̀! Ready To Speak With Confidence?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Create A Family Or Tutor Account',
  },
  yo: {
    siteLangLabel: 'Èdè ojú òpó',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Kọ́ Yorùbá, Igbo, Hausa, àti Kiswahili pẹ̀lú ẹ̀kọ́ ojoojúmọ́, ìtàn, àti eré kóòdù.',
    mascotWelcome: 'Ẹ káàbọ̀! Ṣé o ti ṣetán láti bẹ̀rẹ̀?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Ṣẹ̀dá àkántì ẹbí tàbí olùkọ́',
  },
  ig: {
    siteLangLabel: 'Asụsụ saịtị',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Mụta Yorùbá, Igbo, Hausa, na Kiswahili site na nkuzi kwa ụbọchị, akụkọ, na koodu.',
    mascotWelcome: 'Nnọọ! Ị dịla njikere ịmalite?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Mepụta akaụntụ ezinụlọ ma ọ bụ onye nkuzi',
  },
  ha: {
    siteLangLabel: 'Harshen shafi',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Koyi Yorùbá, Igbo, Hausa, da Kiswahili ta hanyar darussa, labarai, da wasannin lamba.',
    mascotWelcome: 'Barka da zuwa! Ka shirya farawa?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Buɗe asusun iyali ko malami',
  },
  sw: {
    siteLangLabel: 'Lugha ya tovuti',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Jifunze Yorùbá, Igbo, Hausa, na Kiswahili kupitia masomo mafupi, hadithi, na michezo ya kodi.',
    mascotWelcome: 'Karibu! Uko tayari kuanza?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Fungua akaunti ya familia au mwalimu',
  },
};

const WIZARD_PROFICIENCY = [
  { id: 'beginner', level: 1, title: "I'm new to the language", detail: 'Start from greetings, sounds, and tone marks' },
  { id: 'some', level: 2, title: 'I know some common words', detail: 'Build everyday phrases for home and family' },
  { id: 'conversational', level: 3, title: 'I can have basic conversations', detail: 'Sharpen fluency, proverbs, and storytelling' },
];

const WIZARD_AGE_GROUPS = [
  { id: 'kids', label: 'Kids', detail: '4–7 yrs' },
  { id: 'juniors', label: 'Juniors', detail: '8–12 yrs' },
  { id: 'teens', label: 'Teens', detail: '13–17 yrs' },
  { id: 'adults', label: 'Adults', detail: '18+ yrs' },
];

const WIZARD_GOALS = [
  { minutes: 5, label: 'Casual', icon: '🌱', detail: '5m · Warm daily habit' },
  { minutes: 10, label: 'Regular', icon: '🔥', detail: '10m · Steady progress' },
  { minutes: 15, label: 'Serious', icon: '⚡', detail: '15m · Fast fluency' },
];

function loadWizardPrefs() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(ONBOARDING_PREFS_KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  const siteLanguage = (() => {
    try {
      const s = localStorage.getItem(SITE_LANG_KEY) || 'en';
      return SITE_LANG_COPY[s] ? s : 'en';
    } catch {
      return 'en';
    }
  })();
  return {
    language: WIZARD_LANGUAGES.some((l) => l.code === saved.language) ? saved.language : 'yo',
    siteLanguage,
    proficiency: WIZARD_PROFICIENCY.some((p) => p.id === saved.proficiency) ? saved.proficiency : '',
    ageGroup: WIZARD_AGE_GROUPS.some((a) => a.id === saved.ageGroup) ? saved.ageGroup : 'juniors',
    dailyGoalMinutes: WIZARD_GOALS.some((g) => g.minutes === Number(saved.dailyGoalMinutes)) ? Number(saved.dailyGoalMinutes) : 10,
  };
}

let wizardPrefs = loadWizardPrefs();

function saveWizardPrefs() {
  try {
    localStorage.setItem(ONBOARDING_PREFS_KEY, JSON.stringify({
      ...wizardPrefs,
      updatedAt: new Date().toISOString(),
    }));
    localStorage.setItem(SITE_LANG_KEY, wizardPrefs.siteLanguage);
    const chosenLang = WIZARD_LANGUAGES.find((l) => l.code === wizardPrefs.language);
    if (chosenLang) localStorage.setItem(APP_LANG_KEY, chosenLang.appName);
  } catch {
    /* ignore private mode storage failures */
  }
}

function speakSample(text, speechLang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLang;
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  } catch {
    /* ignore unsupported voices */
  }
}

function bindTactilePress() {
  if (window.__p1PressBound) return;
  window.__p1PressBound = true;
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const control = target.closest('.p1-btn, .p1-tile, .p1-lang-chip, .p1-wizard__back');
    if (!control) return;
    control.classList.add('is-pressed');
    const clear = () => {
      control.classList.remove('is-pressed');
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((evt) => control.removeEventListener(evt, clear));
    };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((evt) => control.addEventListener(evt, clear));
  }, { passive: true });
}
bindTactilePress();
const CHILD_AVATAR_ART = {
  'child-avatar-boy': {
    file: 'child-avatar-boy.png',
    alt: 'Smiling boy wearing green and yellow traditional clothing',
    kind: 'boy',
    width: 1374,
    height: 1145,
  },
};
const AVATARS = Object.keys(CHILD_AVATAR_ART);
const DEFAULT_CHILD_AVATAR = 'child-avatar-boy';
const LEGACY_CHILD_AVATARS = new Map([
  ['avatar-child', 'child-avatar-boy'],
  ['avatar-child-2', 'child-avatar-boy'],
  ['avatar-child-3', 'child-avatar-boy'],
  ['child-avatar-girl', 'child-avatar-boy'],
]);
const EDUCATOR_TIME_ZONES = new Set([
  'Europe/London', 'Africa/Lagos', 'Africa/Accra',
  'America/New_York', 'America/Los_Angeles',
]);
const main = document.querySelector('#main');
const toastRoot = document.querySelector('#toast-root');
let splashTimeout;
let activeRender = 0;

const asset = (path) => resolveLegacyAsset(`onboarding-reference/${path}`);

function childAvatarDetails(id) {
  const avatarId = AVATARS.includes(id)
    ? id
    : LEGACY_CHILD_AVATARS.get(id) || DEFAULT_CHILD_AVATAR;
  return CHILD_AVATAR_ART[avatarId];
}

function childAvatarSource(id) {
  return asset(childAvatarDetails(id).file, false);
}

function childAvatarImage(id, alt = null) {
  const avatar = childAvatarDetails(id);
  return `<img src="${asset(avatar.file, false)}" alt="${escapeHtml(alt ?? avatar.alt)}" width="${avatar.width}" height="${avatar.height}" data-avatar-kind="${avatar.kind}" loading="lazy" decoding="async">`;
}

const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  learn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16M8 7h8M8 11h7"/></svg>',
  culture: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  game: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 8h10a4 4 0 0 1 3.8 5.2l-1.1 3.5a2 2 0 0 1-3.2 1l-2-1.6h-5l-2 1.6a2 2 0 0 1-3.2-1l-1.1-3.5A4 4 0 0 1 7 8Z"/><path d="M8 11v4m-2-2h4m6-1h.01M18 14h.01"/></svg>',
  story: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M8 7h8m-8 4h7m-7 4h5"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-2-11-4 14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function toast(message, kind = 'status') {
  toastRoot.innerHTML = `<div class="toast" role="${kind === 'error' ? 'alert' : 'status'}">${escapeHtml(message)}</div>`;
  window.setTimeout(() => { toastRoot.innerHTML = ''; }, 4000);
}

function navigate(path) {
  window.clearTimeout(splashTimeout);
  history.pushState({}, '', `${window.location.pathname}#${path}`);
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function routeFromLocation() {
  const hashRoute = window.location.hash.slice(1);
  if (hashRoute.startsWith('/')) return hashRoute;
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return path.startsWith('/onboarding/') ? path : '/onboarding/splash';
}

function selectedRole() {
  return localStorage.getItem(ROLE_KEY) || 'child';
}

function roleName(role) {
  return role === 'educator' || role === 'tutor' ? 'Tutor' : role === 'parent' ? 'Parent' : 'Child';
}

function topbar(title = '', back = '', skipRoute = '') {
  return `<header class="topbar">
    ${back
      ? `<button type="button" class="icon-button" data-route="${escapeHtml(back)}" aria-label="Go back">←</button>`
      : '<span class="topbar-spacer"></span>'}
    <span class="brand-mark"><img src="${asset('splash-tree.png')}" alt="">${escapeHtml(title || 'Ìdíléwa')}</span>
    ${skipRoute
      ? `<button type="button" class="skip" data-route="${escapeHtml(skipRoute)}">Skip</button>`
      : '<span class="topbar-spacer"></span>'}
  </header>`;
}

function splashScreen() {
  document.title = 'Ìdíléwa';
  main.innerHTML = `<section class="splash" aria-label="Ìdíléwa welcome">
    <div class="splash-inner">
      <img class="splash-logo" src="${V5_ASSETS.journey.sm}" alt="Ìdíléwa welcome illustration">
      <h1>Ìdílẹ́wà</h1>
      <p>Preserving and Promoting African Voice</p>
      <span class="splash-loader" role="status" aria-label="Loading Idilewa"></span>
      <div class="splash-art">
        <img src="${V5_ASSETS.roleLearn.full}" srcset="${V5_ASSETS.roleLearn.srcset}" sizes="(max-width: 640px) 100vw, 480px" alt="Smiling learner ready to explore African languages" loading="eager" decoding="async" />
      </div>
    </div>
  </section>`;
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    gsap.fromTo('.splash-logo', { opacity: 0, scale: 0.82 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power3.out' });
    gsap.fromTo('.splash-art', { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 0.9, delay: 0.25, ease: 'power3.out' });
  }
  splashTimeout = window.setTimeout(() => {
    try {
      localStorage.setItem(INTRO_SEEN_KEY, 'true');
    } catch (error) {
      toast('This browser could not save your welcome preference. You can still continue.', 'error');
    }
    navigate('/onboarding/welcome');
  }, 2600);
}

function welcomeScreen() {
  document.title = 'Ìdíléwa — Our Language. Our Future.';
  const copy = SITE_LANG_COPY[wizardPrefs.siteLanguage] || SITE_LANG_COPY.en;
  main.innerHTML = `<section class="p1-landing" data-p1-root aria-label="Ìdíléwa welcome">
    <header class="p1-landing__header">
      <a class="p1-landing__brand" href="/" aria-label="Ìdíléwa home">
        <img src="/assets/idilewa-mark.png" alt="" width="34" height="34">
        <strong>Ìdíléwa</strong>
      </a>
      <label class="p1-site-lang" for="p1SiteLanguage">
        <span class="p1-site-lang__label">${escapeHtml(copy.siteLangLabel)}</span>
        <select id="p1SiteLanguage" class="p1-site-lang__select" aria-label="Site language">
          <option value="en"${wizardPrefs.siteLanguage === 'en' ? ' selected' : ''}>English</option>
          <option value="yo"${wizardPrefs.siteLanguage === 'yo' ? ' selected' : ''}>Yorùbá</option>
          <option value="ig"${wizardPrefs.siteLanguage === 'ig' ? ' selected' : ''}>Igbo</option>
          <option value="ha"${wizardPrefs.siteLanguage === 'ha' ? ' selected' : ''}>Hausa</option>
          <option value="sw"${wizardPrefs.siteLanguage === 'sw' ? ' selected' : ''}>Kiswahili</option>
        </select>
      </label>
    </header>

    <div class="p1-landing__hero">
      <div class="p2-hero-visual">
        <div class="p2-hero-illustration">
          <img src="${V5_ASSETS.roleExplore.full}" srcset="${V5_ASSETS.roleExplore.srcset}" sizes="(max-width: 767px) 92vw, 520px" alt="Two smiling African learners exploring languages together" loading="eager" decoding="async" />
        </div>
        <div class="p2-hero-mascot-dock">
          ${createAnimatedMascotMarkup({
            id: 'p1LandingMascot',
            state: 'jump',
            size: 'md',
            src: V5_ASSETS.journey.sm,
            message: copy.mascotWelcome,
            label: 'Ìdíléwa companion welcoming you',
          })}
        </div>
      </div>

      <div class="p1-landing__copy">
        <h1 class="p1-landing__title">${escapeHtml(copy.heroTitle)}</h1>
        <p class="p1-landing__subtitle">${escapeHtml(copy.heroSubtitle)}</p>
        <div class="p1-landing__ctas">
          <button type="button" class="p1-btn p1-btn--primary" data-route="/onboarding/wizard/language">${escapeHtml(copy.getStarted)}</button>
          <a class="p1-btn p1-btn--secondary" href="/login">${escapeHtml(copy.haveAccount)}</a>
        </div>
        <p class="p1-landing__aux">
          <button type="button" data-route="/onboarding/role">${escapeHtml(copy.familyLink)}</button>
        </p>
      </div>
    </div>

    <div class="p1-lang-strip-wrap">
      <div class="p1-lang-strip" role="list" aria-label="Available languages">
        ${WIZARD_LANGUAGES.map((lang) => `
          <button type="button" role="listitem" class="p1-lang-chip" data-pick-lang="${lang.code}" aria-label="Start learning ${escapeHtml(lang.label)}">
            ${createLanguageEmblemSvg(lang.code)}
            <span class="p1-lang-chip__text">
              <strong>${escapeHtml(lang.label)}</strong>
              <small>${escapeHtml(lang.greeting)}</small>
            </span>
          </button>
        `).join('')}
      </div>
    </div>
  </section>`;

  const mascot = document.querySelector('#p1LandingMascot');
  welcomeTimers.push(window.setTimeout(() => {
    setAnimatedMascotState(mascot, 'idle');
  }, 900));

  document.querySelector('#p1SiteLanguage')?.addEventListener('change', (event) => {
    wizardPrefs.siteLanguage = SITE_LANG_COPY[event.currentTarget.value] ? event.currentTarget.value : 'en';
    saveWizardPrefs();
    playTapPop();
    welcomeScreen();
  });

  document.querySelectorAll('[data-pick-lang]').forEach((button) => {
    button.addEventListener('click', () => {
      const code = button.getAttribute('data-pick-lang');
      if (code) {
        playTapPop();
        wizardPrefs.language = code;
        saveWizardPrefs();
        navigate('/onboarding/wizard/proficiency');
      }
    });
  });
}

function wizardHeader(step, backRoute) {
  const ratio = Math.min(1, Math.max(0.16, step / 3));
  return `<header class="p2-wizard-header">
    <button type="button" class="p1-wizard__back" data-route="${escapeHtml(backRoute)}" aria-label="Go back">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
    </button>
    <div class="p1-progress-track" role="progressbar" aria-label="Onboarding progress" aria-valuemin="1" aria-valuemax="3" aria-valuenow="${step}">
      <span class="p1-progress-fill" style="--p1-progress:${ratio}"></span>
    </div>
  </header>`;
}

function wizardLanguageScreen() {
  document.title = 'Choose your language — Ìdíléwa';
  main.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 1: Choose a language">
    ${wizardHeader(1, '/onboarding/welcome')}
    <div class="p1-wizard__body">
      <div class="p1-wizard__intro">
        ${createAnimatedMascotMarkup({
          id: 'p1WizardMascot',
          state: 'encourage',
          size: 'sm',
          src: V5_ASSETS.vocabulary.sm,
          message: 'Which African language would you like to learn first?',
        })}
        <h1 class="p1-wizard__title">I want to learn…</h1>
      </div>
      <div class="p1-wizard__grid p1-wizard__grid--langs" role="radiogroup" aria-label="Select language">
        ${WIZARD_LANGUAGES.map((lang) => {
          const selected = wizardPrefs.language === lang.code;
          return `<div class="p1-tile p1-option${selected ? ' is-selected' : ''}" role="radio" tabindex="0" aria-checked="${selected}" data-wizard-lang="${lang.code}">
            ${createLanguageEmblemSvg(lang.code)}
            <span class="p1-option__meta">
              <strong>${escapeHtml(lang.label)}</strong>
              <small>${escapeHtml(lang.greeting)} · ${escapeHtml(lang.note)}</small>
            </span>
            <button type="button" class="p1-option__listen" data-speak-text="${escapeHtml(lang.greeting)}" data-speak-lang="${lang.speechLang}" aria-label="Listen to ${escapeHtml(lang.label)} greeting">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>
            </button>
          </div>`;
        }).join('')}
      </div>
    </div>
    <footer class="p1-wizard__footer">
      <div class="p1-wizard__footer-inner">
        <span class="p1-wizard__hint">Tap the speaker icon to hear each greeting.</span>
        <button type="button" class="p1-btn p1-btn--primary p1-wizard__cta" id="p1LangContinue">CONTINUE</button>
      </div>
    </footer>
  </section>`;

  const mascot = document.querySelector('#p1WizardMascot');
  const selectLang = (code) => {
    wizardPrefs.language = code;
    saveWizardPrefs();
    playTapPop();
    document.querySelectorAll('[data-wizard-lang]').forEach((node) => {
      const isSelected = node.getAttribute('data-wizard-lang') === code;
      node.classList.toggle('is-selected', isSelected);
      node.setAttribute('aria-checked', String(isSelected));
    });
    const picked = WIZARD_LANGUAGES.find((l) => l.code === code);
    if (picked) setAnimatedMascotState(mascot, 'celebrate', `${picked.greeting} Wonderful choice!`);
  };

  document.querySelectorAll('[data-wizard-lang]').forEach((node) => {
    node.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('[data-speak-text]')) return;
      selectLang(node.getAttribute('data-wizard-lang'));
    });
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectLang(node.getAttribute('data-wizard-lang'));
      }
    });
  });

  document.querySelectorAll('[data-speak-text]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      btn.classList.add('is-speaking');
      window.setTimeout(() => btn.classList.remove('is-speaking'), 900);
      speakSample(btn.getAttribute('data-speak-text') || '', btn.getAttribute('data-speak-lang') || 'yo-NG');
    });
  });

  document.querySelector('#p1LangContinue')?.addEventListener('click', () => {
    playTapPop();
    saveWizardPrefs();
    navigate('/onboarding/wizard/proficiency');
  });
}

function wizardProficiencyScreen() {
  const chosen = WIZARD_LANGUAGES.find((l) => l.code === wizardPrefs.language) || WIZARD_LANGUAGES[0];
  document.title = `Your ${chosen.label} level — Ìdíléwa`;
  main.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 2: Proficiency level">
    ${wizardHeader(2, '/onboarding/wizard/language')}
    <div class="p1-wizard__body">
      <div class="p1-wizard__intro">
        <div class="p2-wizard-companion">
          ${createAnimatedMascotMarkup({
            id: 'p1WizardMascot',
            state: 'encourage',
            size: 'sm',
            src: V5_ASSETS.academy.sm,
            message: `How much ${chosen.label} do you already know?`,
          })}
        </div>
        <h1 class="p1-wizard__title">Tell us your starting level</h1>
      </div>
      <div class="p1-wizard__grid" role="radiogroup" aria-label="Select proficiency">
        ${WIZARD_PROFICIENCY.map((opt) => {
          const selected = wizardPrefs.proficiency === opt.id;
          return `<button type="button" class="p1-tile p1-option${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-wizard-level="${opt.id}">
            <span class="p1-level-bars" aria-hidden="true">
              <i class="${opt.level >= 1 ? 'is-filled' : ''}"></i>
              <i class="${opt.level >= 2 ? 'is-filled' : ''}"></i>
              <i class="${opt.level >= 3 ? 'is-filled' : ''}"></i>
              <i></i>
            </span>
            <span class="p1-option__meta">
              <strong>${escapeHtml(opt.title)}</strong>
              <small>${escapeHtml(opt.detail)}</small>
            </span>
          </button>`;
        }).join('')}
      </div>
    </div>
    <footer class="p1-wizard__footer">
      <div class="p1-wizard__footer-inner">
        <span class="p1-wizard__hint">We’ll match Stage 1 to your comfort zone.</span>
        <button type="button" class="p1-btn p1-btn--primary p1-wizard__cta" id="p1LevelContinue"${wizardPrefs.proficiency ? '' : ' disabled'}>CONTINUE</button>
      </div>
    </footer>
  </section>`;

  const mascot = document.querySelector('#p1WizardMascot');
  const continueBtn = document.querySelector('#p1LevelContinue');

  document.querySelectorAll('[data-wizard-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-wizard-level');
      wizardPrefs.proficiency = id;
      saveWizardPrefs();
      playTapPop();
      document.querySelectorAll('[data-wizard-level]').forEach((node) => {
        const isSelected = node.getAttribute('data-wizard-level') === id;
        node.classList.toggle('is-selected', isSelected);
        node.setAttribute('aria-checked', String(isSelected));
      });
      if (continueBtn) continueBtn.disabled = false;
      setAnimatedMascotState(mascot, 'celebrate', 'Awesome! One last quick pick.');
    });
  });

  continueBtn?.addEventListener('click', () => {
    if (!wizardPrefs.proficiency) return;
    playTapPop();
    navigate('/onboarding/wizard/goal');
  });
}

function wizardGoalScreen() {
  const chosen = WIZARD_LANGUAGES.find((l) => l.code === wizardPrefs.language) || WIZARD_LANGUAGES[0];
  document.title = 'Age group & daily goal — Ìdíléwa';
  main.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 3: Age group and daily goal">
    ${wizardHeader(3, '/onboarding/wizard/proficiency')}
    <div class="p1-wizard__body">
      <div class="p1-wizard__intro">
        ${createAnimatedMascotMarkup({
          id: 'p1WizardMascot',
          state: 'idle',
          size: 'sm',
          src: V5_ASSETS.journey.sm,
          message: 'Pick an age group, then tap a daily goal to jump straight into Stage 1!',
        })}
        <h1 class="p1-wizard__title">Age group &amp; daily goal</h1>
      </div>

      <p class="p1-wizard__section-label">Age group</p>
      <div class="p2-age-grid" role="radiogroup" aria-label="Select age group">
        ${WIZARD_AGE_GROUPS.map((group) => {
          const selected = wizardPrefs.ageGroup === group.id;
          return `<button type="button" class="p1-tile p2-age-tile${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-wizard-age="${group.id}">
            <strong>${escapeHtml(group.label)}</strong>
            <small>${escapeHtml(group.detail)}</small>
          </button>`;
        }).join('')}
      </div>

      <p class="p1-wizard__section-label">Tap your daily goal to start ${escapeHtml(chosen.label)} Stage 1</p>
      <div class="p2-goal-grid" role="group" aria-label="Choose daily goal">
        ${WIZARD_GOALS.map((goal) => {
          const selected = Number(wizardPrefs.dailyGoalMinutes) === goal.minutes;
          return `<button type="button" class="p1-tile p2-goal-card${selected ? ' is-selected' : ''}" data-wizard-goal="${goal.minutes}">
            <span class="p2-goal-card__top">
              <span class="p2-goal-card__icon" aria-hidden="true">${goal.icon}</span>
              <span class="p2-goal-card__mins">${goal.minutes} min</span>
            </span>
            <strong>${escapeHtml(goal.label)}</strong>
            <small>${escapeHtml(goal.detail)}</small>
          </button>`;
        }).join('')}
      </div>
    </div>
  </section>`;

  const mascot = document.querySelector('#p1WizardMascot');

  document.querySelectorAll('[data-wizard-age]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-wizard-age');
      wizardPrefs.ageGroup = id;
      saveWizardPrefs();
      playTapPop();
      document.querySelectorAll('[data-wizard-age]').forEach((node) => {
        const isSelected = node.getAttribute('data-wizard-age') === id;
        node.classList.toggle('is-selected', isSelected);
        node.setAttribute('aria-checked', String(isSelected));
      });
      setAnimatedMascotState(mascot, 'encourage', 'Great! Tap Casual, Regular, or Serious to start Stage 1.');
    });
  });

  document.querySelectorAll('[data-wizard-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const minutes = Number(btn.getAttribute('data-wizard-goal')) || 10;
      wizardPrefs.dailyGoalMinutes = minutes;
      wizardPrefs.completedAt = new Date().toISOString();
      saveWizardPrefs();
      try {
        localStorage.setItem(ONBOARDING_KEY, 'true');
        localStorage.setItem(INTRO_SEEN_KEY, 'true');
        localStorage.setItem(APP_LANG_KEY, chosen.appName);
      } catch {
        /* ignore */
      }
      document.querySelectorAll('[data-wizard-goal]').forEach((node) => {
        node.classList.toggle('is-selected', node === btn);
        node.disabled = true;
      });
      playCelebrateFanfare();
      setAnimatedMascotState(mascot, 'jump', `${chosen.greeting} Taking you to Stage 1!`);
      window.setTimeout(() => {
        setAnimatedMascotState(mascot, 'celebrate', `${minutes} min/day locked in — off we go!`);
      }, 280);
      window.setTimeout(() => {
        window.location.assign('/?view=learning&startStage=1');
      }, 880);
    });
  });
}

let welcomeTimers = [];
let welcomeTypeTimer;
let welcomeRotatorTimer;

function clearWelcomeMotion() {
  welcomeTimers.forEach((timer) => window.clearTimeout(timer));
  welcomeTimers = [];
  if (welcomeTypeTimer) {
    window.clearTimeout(welcomeTypeTimer);
    welcomeTypeTimer = null;
  }
  if (welcomeRotatorTimer) {
    window.clearInterval(welcomeRotatorTimer);
    welcomeRotatorTimer = null;
  }
}

function bindWelcomeMotion() {
  const root = document.querySelector('.welcome-stage');
  if (!root) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rotator = root.querySelector('#welcomeRotator');
  const prompt = root.querySelector('#demoPrompt');
  const keyboard = root.querySelector('#demoKeyboard');
  const preview = root.querySelector('#demoPreview');
  const video = root.querySelector('#demoVideo');
  const hearts = root.querySelector('#demoHearts');
  const actionButton = root.querySelector('#demoActionBtn');
  if (!rotator || !prompt || !preview || !video || !actionButton) return;

  const phrases = [
    'Learn Yorùbá, Igbo, Hausa and Swahili through culture, stories, games and code.',
    'Hear proverbs, sing songs, and speak with confidence every day.',
    'One joyful lesson at a time, with your family beside you.',
  ];
  const promptText = 'Tell me a Yorùbá story about a brave tortoise';
  let phraseIndex = 0;

  if (!reduce) {
    welcomeRotatorTimer = window.setInterval(() => {
      if (!document.body.contains(rotator)) {
        window.clearInterval(welcomeRotatorTimer);
        return;
      }
      phraseIndex = (phraseIndex + 1) % phrases.length;
      gsap.to(rotator, {
        opacity: 0,
        y: -6,
        duration: 0.28,
        ease: 'power2.in',
        onComplete: () => {
          rotator.textContent = phrases[phraseIndex];
          gsap.fromTo(rotator, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.34, ease: 'power2.out' });
        },
      });
    }, 3200);
  }

  function typePrompt() {
    if (reduce) {
      prompt.value = promptText;
      keyboard?.classList.add('is-up');
      return;
    }
    keyboard?.classList.add('is-up');
    prompt.value = '';
    let cursor = 0;
    const step = () => {
      if (!document.body.contains(prompt)) return;
      prompt.value = promptText.slice(0, ++cursor);
      if (cursor < promptText.length) welcomeTypeTimer = window.setTimeout(step, 38);
    };
    welcomeTypeTimer = window.setTimeout(step, 520);
  }

  function burstHearts() {
    if (reduce || !hearts) return;
    hearts.replaceChildren();
    const emojis = ['💚', '💛', '❤️', '🧡'];
    for (let i = 0; i < 12; i += 1) {
      const heart = document.createElement('span');
      heart.className = 'demo-heart';
      heart.textContent = emojis[i % emojis.length];
      heart.style.left = `${8 + Math.random() * 80}%`;
      hearts.appendChild(heart);
    }
    hearts.querySelectorAll('.demo-heart').forEach((node, index) => {
      const drift = (Math.random() - 0.5) * 64;
      const rise = 90 + Math.random() * 70;
      gsap.fromTo(
        node,
        { y: 18, x: 0, scale: 0.2, opacity: 0 },
        {
          y: -rise,
          x: drift,
          scale: 1,
          opacity: 1,
          duration: 0.8,
          delay: index * 0.055,
          ease: 'back.out(2.4)',
          onComplete: () => {
            gsap.to(node, { opacity: 0, duration: 0.35, delay: 0.25, onComplete: () => node.remove() });
          },
        },
      );
    });
  }

  actionButton.addEventListener('click', () => {
    preview.hidden = false;
    video.classList.remove('is-sharp');
    if (reduce) {
      video.classList.add('is-sharp');
      return;
    }
    void video.offsetWidth;
    gsap.fromTo(video, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power3.out' });
    welcomeTimers.push(window.setTimeout(() => video.classList.add('is-sharp'), 950));
    welcomeTimers.push(window.setTimeout(() => burstHearts(), 1650));
  });

  typePrompt();
}

function roleScreen() {
  const role = localStorage.getItem(ROLE_KEY) || '';
  const cards = [
    ['child', 'As a Child', 'Sign up on your own and start learning.', 'child-avatar-boy.png'],
    ['parent', 'As a Parent', "Follow your child's progress and manage their plan.", 'role-parent.png'],
    ['tutor', 'As a Tutor', 'Teach lessons and share cultural knowledge.', 'role-tutor.png'],
  ];
  document.title = 'Choose your Idilewa account';
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide role-stage">
    ${topbar('', '/onboarding/welcome')}
    <div class="screen-pad">
      <div class="screen-title"><h1>How would you like to join Ìdíléwa?</h1></div>
      <div class="role-list">${cards.map(([key, title, description, image]) => {
        const imageMarkup = key === 'child'
          ? childAvatarImage(DEFAULT_CHILD_AVATAR, '')
          : `<img src="${asset(image)}" alt="" loading="lazy" decoding="async">`;
        return `<button class="role-card ${role === key ? 'selected' : ''}" type="button" data-role="${key}" aria-pressed="${role === key}">
          ${imageMarkup}
          <span><strong>${title}</strong><small>${description}</small></span>
          <span class="chevron" aria-hidden="true">›</span>
        </button>`;
      }).join('')}</div>
      <p class="login-link">Already have an account? <a href="/login.html">Log in</a></p>
    </div>
  </div></div></section>`;
}

function profileScreen() {
  const role = selectedRole();
  if (role === 'parent') return parentProfileScreen();
  if (role === 'tutor') return tutorProfileScreen();
  return childProfileScreen();
}

function childProfileScreen() {
  const defaultAvatar = childAvatarDetails(DEFAULT_CHILD_AVATAR);
  document.title = 'Create your child profile';
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('Create Profile', '/onboarding/role')}
    <div class="screen-pad">
      <div class="screen-title profile-heading"><h1 id="child-profile-heading">Create Your Profile</h1><p>Let’s set up your learning profile.</p></div>
      <form id="child-profile-form" aria-labelledby="child-profile-heading">
        <div class="profile-layout">
          <aside class="profile-hero child-profile-hero">
            <img src="${childAvatarSource(DEFAULT_CHILD_AVATAR)}" alt="${defaultAvatar.alt}" width="${defaultAvatar.width}" height="${defaultAvatar.height}" data-avatar-kind="${defaultAvatar.kind}">
            <h2>Your avatar</h2>
            <input type="hidden" name="avatar" value="${DEFAULT_CHILD_AVATAR}">
          </aside>
          <div class="profile-form-content">
            <div class="form-grid">
              <div class="field"><label for="child-name">Nickname</label><input id="child-name" name="name" autocomplete="nickname" maxlength="80" enterkeyhint="next" required></div>
              <div class="field"><label for="child-password">Password</label><input id="child-password" name="password" type="password" autocomplete="new-password" minlength="12" aria-describedby="password-help" enterkeyhint="next" required><small id="password-help">At least 12 characters with uppercase, lowercase, a number, and a symbol.</small></div>
              <div class="field"><label for="child-age">Age group</label><select id="child-age" name="age" autocomplete="off" required><option value="">Choose age</option><option value="3-5">3–5 years</option><option value="6-10">6–10 years</option><option value="11-14">11–14 years</option><option value="15+">15+ years</option></select></div>
              <div class="field"><label for="child-language">Language to learn</label><select id="child-language" name="language" required><option value="">Choose language</option><option value="Yorùbá">Yorùbá</option><option value="Igbo">Igbo</option><option value="Hausa">Hausa</option><option value="Swahili">Swahili</option></select></div>
              <div class="field full"><label for="child-email">Account email</label><input id="child-email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" enterkeyhint="next" required></div>
              <div class="field full"><label for="guardian-code">Verified parent or guardian approval code</label><input id="guardian-code" name="guardianCode" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" aria-describedby="guardian-help" enterkeyhint="done" required><small id="guardian-help">A valid six-digit parent or guardian approval code is required before a child account can be created.</small></div>
            </div>
            <p class="form-error" id="child-error" role="alert" aria-live="polite"></p>
            <div class="profile-actions"><button class="primary-button" type="submit">Create Child Account <span aria-hidden="true">→</span></button></div>
          </div>
        </div>
      </form>
    </div>
  </div></div></section>`;
}

function parentProfileScreen() {
  document.title = 'Create your parent profile';
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('Parent Profile', '/onboarding/role')}
    <div class="screen-pad">
      <div class="profile-layout">
        <aside class="profile-hero"><img src="${asset('role-parent.png')}" alt="Parent profile illustration"><h2>Parent Profile</h2><p>Create your family account.</p></aside>
        <form id="parent-profile-form">
          <div class="form-grid">
            <div class="field full"><label for="parent-name">Full name</label><input id="parent-name" name="name" autocomplete="name" maxlength="120" required></div>
            <div class="field full"><label for="parent-email">Email address</label><input id="parent-email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
            <div class="field"><label for="parent-phone">Phone number</label><input id="parent-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" pattern="[+]?[0-9() .-]{7,24}" maxlength="24" required></div>
            <div class="field"><label for="parent-password">Password</label><input id="parent-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div>
            <div class="field full"><label for="parent-goal">Learning goal</label><select id="parent-goal" name="goal"><option>Build a consistent learning habit</option><option>Support school learning</option><option>Preserve family language</option><option>Prepare for cultural events</option></select></div>
          </div>
          <p class="form-error" id="parent-error" role="alert" aria-live="polite"></p>
          <div class="profile-actions"><button class="primary-button" type="submit">Create Parent Account <span aria-hidden="true">→</span></button></div>
        </form>
      </div>
    </div>
  </div></div></section>`;
}

function tutorProfileScreen() {
  document.title = 'Create your tutor profile';
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage wide">
    ${topbar('Tutor Profile', '/onboarding/role')}
    <div class="screen-pad">
      <div class="profile-layout">
        <aside class="profile-hero"><img src="${asset('role-tutor.png')}" alt="Tutor profile illustration"><h2>Tutor Profile</h2><p>Share your language knowledge.</p></aside>
        <form id="tutor-profile-form">
          <div class="form-grid">
            <div class="field full"><label for="tutor-name">Full name</label><input id="tutor-name" name="name" autocomplete="name" maxlength="120" required></div>
            <div class="field full"><label for="tutor-email">Email address</label><input id="tutor-email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
            <div class="field"><label for="tutor-phone">Phone number</label><input id="tutor-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" pattern="[+]?[0-9() .-]{7,24}" maxlength="24" required></div>
            <div class="field"><label for="tutor-language">Language taught</label><select id="tutor-language" name="language" required><option value="">Choose language</option><option>Yorùbá</option><option>Igbo</option><option>Hausa</option><option value="Kiswahili">Swahili</option></select></div>
            <div class="field"><label for="tutor-experience">Teaching experience</label><select id="tutor-experience" name="teachingExperience" required><option value="">Choose experience</option><option>Less than 1 year</option><option>1–3 years</option><option>4–7 years</option><option>8+ years</option></select></div>
            <div class="field"><label for="tutor-password">Password</label><input id="tutor-password" name="password" type="password" autocomplete="new-password" minlength="12" required></div>
            <div class="field"><label for="tutor-country">Country</label><select id="tutor-country" name="country" autocomplete="country-name" required><option value="">Choose country</option><option>United Kingdom</option><option>Nigeria</option><option>Ghana</option><option>United States</option><option>Canada</option><option>Other</option></select></div>
            <div class="field full"><label for="tutor-bio">Short biography</label><textarea id="tutor-bio" name="bio" maxlength="500" required></textarea></div>
          </div>
          <p class="form-error" id="tutor-error" role="alert" aria-live="polite"></p>
          <div class="profile-actions"><button class="primary-button" type="submit">Submit for Verification <span aria-hidden="true">→</span></button></div>
        </form>
      </div>
    </div>
  </div></div></section>`;
}

function bottomNav(active) {
  const destinations = [
    ['home', '/dashboard/child', 'Home'],
    ['learn', '/learn', 'Learn'],
    ['culture', '/explore', 'Explore'],
    ['profile', '/profile', 'Profile'],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation">
    ${destinations.map(([key, path, label]) => `<a class="${active === key ? 'active' : ''}" href="/onboarding.html#${path}" data-route="${path}" ${active === key ? 'aria-current="page"' : ''}>${icons[key]}<span>${label}</span></a>`).join('')}
  </nav>`;
}

function appShell(active, content, user) {
  const name = escapeHtml(user.name || user.nickname || roleName(user.role));
  const avatar = childAvatarDetails(user.onboarding_avatar);
  main.innerHTML = `<section class="journey"><div class="journey-shell"><div class="phone-stage app-stage">
    <header class="app-header">
      <a class="brand-mark" href="/onboarding.html#/dashboard/child" data-route="/dashboard/child"><img src="${asset('splash-tree.png')}" alt="">Ìdíléwa</a>
      <a class="profile-mini" href="/onboarding.html#/profile" data-route="/profile"><span><strong>${name}</strong><br><small>${roleName(user.role)} account</small></span><img src="${childAvatarSource(user.onboarding_avatar)}" alt="" width="${avatar.width}" height="${avatar.height}" data-avatar-kind="${avatar.kind}"></a>
    </header>
    ${content}
    ${bottomNav(active)}
  </div></div></section>`;
}

function childHome(user, progress, progressError) {
  const name = escapeHtml(user.name || user.nickname || 'Learner');
  const language = escapeHtml(user.selected_language || user.language || 'your language');
  const avatar = childAvatarDetails(user.onboarding_avatar);
  const total = Array.isArray(progress) ? progress.length : null;
  const countMarkup = progressError
    ? `<p class="inline-error" role="status">${escapeHtml(progressError)}</p>`
    : total === null
      ? '<p class="muted">Your completed learning activities will appear here.</p>'
      : `<div class="stat-card"><div><small>Completed activities</small><strong>${total}</strong></div>${icons.learn}</div>`;
  return `<div class="app-content">
    <section class="home-greeting"><img src="${childAvatarSource(user.onboarding_avatar)}" alt="" width="${avatar.width}" height="${avatar.height}" data-avatar-kind="${avatar.kind}" loading="lazy" decoding="async"><div><h1>Hello, ${name}!</h1><p>Keep learning ${language}.</p></div></section>
    <div class="home-progress">${countMarkup}</div>
    <section class="continue-card">
      <div><h2>Continue learning</h2><p>${total ? `${total} completed ${total === 1 ? 'activity' : 'activities'} in your account.` : 'Start a lesson in your chosen language.'}</p><a class="primary-button" href="/course.html">Open your course</a></div>
      ${childAvatarImage(user.onboarding_avatar)}
    </section>
    <section class="home-section">
      <h2>Keep exploring</h2>
      <div class="category-grid">
        <a class="category-card" href="/kids.html"><span>${icons.game}</span><strong>Games</strong></a>
        <a class="category-card" href="/heritage-library.html"><span>${icons.story}</span><strong>Stories</strong></a>
        <a class="category-card" href="/onboarding.html#/explore" data-route="/explore"><span>${icons.culture}</span><strong>Culture</strong></a>
        <a class="category-card" href="/development-center.html"><span>${icons.code}</span><strong>Code</strong></a>
      </div>
    </section>
    <section class="home-section">
      <div class="home-section-heading"><h2>Our culture</h2><a href="/onboarding.html#/explore" data-route="/explore">See all <span aria-hidden="true">→</span></a></div>
      <div class="home-culture-grid">
        <a href="/onboarding.html#/explore" data-route="/explore"><img src="${asset('home-culture.png')}" alt="" loading="lazy" decoding="async"><strong>Our Culture</strong></a>
        <a href="/owe.html"><img src="${asset('home-proverbs.png')}" alt="" loading="lazy" decoding="async"><strong>Proverbs</strong></a>
        <a href="/heritage-library.html"><img src="${asset('home-ifa.png')}" alt="" loading="lazy" decoding="async"><strong>Ifá &amp; Games</strong></a>
      </div>
    </section>
  </div>`;
}

async function dashboardScreen(renderId) {
  const user = getCurrentUser();
  if (!user?.id) {
    navigate('/onboarding/welcome');
    return;
  }
  if (user.role === 'parent') {
    window.location.replace('/parents.html#/parent-dashboard');
    return;
  }
  if (user.role === 'educator' || user.role === 'tutor') {
    window.location.replace('/educator-portal.html#/tutor-dashboard');
    return;
  }
  document.title = 'Your learning home';
  let progress = null;
  let progressError = '';
  try {
    progress = await getUserProgress(user.id);
  } catch (error) {
    progressError = error instanceof Error ? error.message : 'Your learning progress could not be loaded.';
  }
  if (renderId !== activeRender) return;
  appShell('home', childHome(user, progress, progressError), user);
}

async function learnScreen(renderId) {
  const user = getCurrentUser();
  if (!user?.id) {
    navigate('/onboarding/welcome');
    return;
  }
  document.title = 'Learn with Ìdíléwa';
  let progress = null;
  let progressError = '';
  try {
    progress = await getUserProgress(user.id);
  } catch (error) {
    progressError = error instanceof Error ? error.message : 'Your learning progress could not be loaded.';
  }
  if (renderId !== activeRender) return;
  const language = escapeHtml(user.selected_language || user.language || 'your chosen language');
  const completed = Array.isArray(progress) ? progress.length : null;
  const progressCopy = progressError
    ? `<p class="inline-error" role="status">${escapeHtml(progressError)}</p>`
    : completed === null
      ? '<p class="muted">Your progress will appear after your lessons load.</p>'
      : `<p class="progress-summary">${completed} completed ${completed === 1 ? 'activity' : 'activities'} in your account.</p>`;
  appShell('learn', `<div class="app-content">
    <section class="lesson-banner">
      <div><p>Learn at your pace</p><h1>${language}</h1><span>Open your course to continue.</span></div>
      <img src="${asset('learn-teacher.png')}" alt="Teacher welcoming learners">
    </section>
    <section class="learn-progress"><h2>Your progress</h2>${progressCopy}</section>
    <section class="lesson-empty">
      <h2>Your next lesson is ready when you are</h2>
      <p>Lessons and completion are managed by your Idilewa course.</p>
      <a class="primary-button" href="/course.html">Open course <span aria-hidden="true">→</span></a>
    </section>
    <a class="secondary-button culture-return" href="/onboarding.html#/explore" data-route="/explore">Explore culture</a>
  </div>`, user);
}

function exploreScreen() {
  const user = getCurrentUser();
  if (!user?.id) {
    navigate('/onboarding/welcome');
    return;
  }
  const cards = [
    ['Proverbs', 'culture-proverbs.png', '/owe.html'],
    ['Oral Traditions', 'culture-traditions.png', '/heritage-library.html'],
    ['Ifá & Games', 'culture-ifa.png', '/heritage-library.html'],
    ['Native Voices', 'culture-voices.png', '/voice_lessons.html'],
  ];
  document.title = 'Explore African culture';
  appShell('culture', `<div class="app-content">
    <div class="explore-heading"><h1>Explore Culture</h1><button class="icon-button" type="button" data-culture-search aria-label="Search cultural collections" aria-expanded="false" aria-controls="culture-search">${icons.search}</button></div>
    <label class="culture-search hidden" id="culture-search"><span class="sr-only">Filter collections</span><input type="search" placeholder="Search collections" autocomplete="off"></label>
    <div class="culture-tabs" role="group" aria-label="Featured collections">
      <a href="/oriki.html">Oríkì</a><a href="/owe.html">Proverbs</a><a href="/heritage-library.html">Traditions</a><a href="/heritage-library.html">Ifá</a>
    </div>
    <a class="culture-feature" href="/oriki.html" data-culture-card><img src="${asset('culture-oriki.png')}" alt="Elder sharing an Oríkì" loading="lazy" decoding="async"><span><strong>Oríkì</strong><small>Celebrate our heritage through powerful oríkì.</small><span class="listen-label">Explore Oríkì <span aria-hidden="true">→</span></span></span></a>
    <div class="culture-grid">${cards.map(([title, image, href]) => `<a class="culture-card" href="${href}" data-culture-card><img src="${asset(image)}" alt="" loading="lazy" decoding="async"><strong>${title}</strong></a>`).join('')}</div>
  </div>`, user);
}

async function profileScreenApp(renderId) {
  const user = getCurrentUser();
  if (!user?.id) {
    navigate('/onboarding/welcome');
    return;
  }
  document.title = 'Your Idilewa profile';
  let progress = null;
  let progressError = '';
  try {
    progress = await getUserProgress(user.id);
  } catch (error) {
    progressError = error instanceof Error ? error.message : 'Your learning progress could not be loaded.';
  }
  if (renderId !== activeRender) return;
  const avatar = childAvatarDetails(user.onboarding_avatar);
  const progressText = progressError
    ? `<p class="inline-error" role="status">${escapeHtml(progressError)}</p>`
    : Array.isArray(progress)
      ? `<p>${progress.length} completed ${progress.length === 1 ? 'activity' : 'activities'}.</p>`
      : '<p>Your completed activities will appear here.</p>';
  appShell('profile', `<div class="app-content profile-app">
    <section class="profile-identity"><img src="${childAvatarSource(user.onboarding_avatar)}" alt="" width="${avatar.width}" height="${avatar.height}" data-avatar-kind="${avatar.kind}" loading="lazy" decoding="async"><div><h1>${escapeHtml(user.name || user.nickname || 'Learner')}</h1><p>${roleName(user.role)} account</p></div></section>
    <section class="profile-progress-card"><div><h2>Your progress</h2>${progressText}</div>${icons.learn}</section>
    <section class="plan-card">
      <h2>My Plan</h2><p>Review your current subscription and available learning plans.</p>
      <a class="primary-button" href="/pricing.html">View plans <span aria-hidden="true">→</span></a>
    </section>
    <nav class="menu-card" aria-label="Profile links">
      <a href="/learner-portal.html">Settings <span aria-hidden="true">›</span></a>
      <a href="/parents.html#/parent-children">Link a Parent <span aria-hidden="true">›</span></a>
      <a href="/faq.html">Help &amp; Support <span aria-hidden="true">›</span></a>
      <a href="/about.html">About Ìdíléwa <span aria-hidden="true">›</span></a>
    </nav>
    <button class="secondary-button profile-sign-out" type="button" data-onboarding-sign-out aria-label="Sign out of ${escapeHtml(roleName(user.role).toLocaleLowerCase())} account">Sign out</button>
  </div>`, user);
}

async function handleProfileSubmit(event, role) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const submit = form.querySelector('[type="submit"]');
  const alert = form.querySelector('.form-error');
  submit.disabled = true;
  submit.textContent = role === 'tutor' ? 'Submitting…' : 'Creating account…';
  alert.textContent = '';
  const data = new FormData(form);
  try {
    if (!isSupabaseConfigured) throw new Error('Account storage is not configured on this deployment.');
    let result;
    if (role === 'child') {
      const code = String(data.get('guardianCode') || '').trim();
      const approvalResponse = await fetch('/api/guardian/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: String(data.get('email')).trim(), code }),
      });
      let approval;
      try {
        approval = await approvalResponse.json();
      } catch (error) {
        throw new Error('The guardian approval service returned an unreadable response. Please try again.', { cause: error });
      }
      if (!approvalResponse.ok || !approval?.approvalId) {
        throw new Error(approval?.error || 'The guardian approval code is invalid or expired.');
      }
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: String(data.get('name')),
        role: 'child',
        guardianAccessRequestId: approval.approvalId,
        redirectRoute: 'profile',
      });
    } else if (role === 'parent') {
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: String(data.get('name')),
        phone: String(data.get('phone') || ''),
        role: 'parent',
        redirectRoute: 'parent-dashboard',
      });
    } else {
      const detectedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      result = await signUp({
        email: String(data.get('email')),
        password: String(data.get('password')),
        name: String(data.get('name')),
        phone: String(data.get('phone') || ''),
        role: 'educator',
        educatorProfile: {
          country: String(data.get('country')),
          timeZone: EDUCATOR_TIME_ZONES.has(detectedTimeZone) ? detectedTimeZone : 'other',
          teachingSubject: String(data.get('language')),
          teachingExperience: String(data.get('teachingExperience')),
          qualifications: String(data.get('bio')),
        },
        redirectRoute: 'tutor-profile',
      });
    }
    if (!result.session) {
      alert.textContent = 'Your account was created. Confirm the email link before signing in.';
      submit.disabled = false;
      submit.textContent = role === 'tutor' ? 'Submit for Verification' : role === 'parent' ? 'Create Parent Account' : 'Create Child Account';
      return;
    }
    let profileWarning = '';
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
      if (role === 'child') localStorage.setItem(INTRO_SEEN_KEY, 'true');
    } catch (error) {
      profileWarning = 'this browser could not save the welcome preference.';
    }
    try {
      await updateUserProfile({
        onboarding_complete: true,
        selected_language: role === 'child' ? String(data.get('language') || '') : undefined,
        age_group: role === 'child' ? String(data.get('age') || '') : undefined,
        onboarding_avatar: role === 'child' ? String(data.get('avatar') || DEFAULT_CHILD_AVATAR) : undefined,
        learning_goal: role === 'parent' ? String(data.get('goal') || '') : undefined,
        teaching_language: role === 'tutor' ? String(data.get('language') || '') : undefined,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Your profile preferences could not be saved.';
      profileWarning = `${profileWarning ? `${profileWarning} ` : ''}Profile preferences could not be saved: ${message}`;
    }
    if (profileWarning) {
      alert.textContent = `Your account was created, but ${profileWarning} Continue when you’re ready.`;
      submit.disabled = false;
      submit.type = 'button';
      submit.textContent = 'Continue to account';
      submit.addEventListener('click', () => {
        if (role === 'child') {
          navigate('/dashboard/child');
          return;
        }
        window.location.assign(role === 'parent'
          ? '/parents.html#/parent-dashboard'
          : '/educator-portal.html#/tutor-profile');
      }, { once: true });
      return;
    }
    if (role === 'child') {
      navigate('/dashboard/child');
      return;
    }
    window.location.assign(role === 'parent'
      ? '/parents.html#/parent-dashboard'
      : '/educator-portal.html#/tutor-profile');
  } catch (error) {
    alert.textContent = error instanceof Error ? error.message : 'Your account could not be created.';
    submit.disabled = false;
    submit.textContent = role === 'tutor' ? 'Submit for Verification' : role === 'parent' ? 'Create Parent Account' : 'Create Child Account';
  }
}

function bindGlobalEvents() {
  document.querySelectorAll('[data-route]').forEach((element) => {
    element.addEventListener('click', (event) => {
      event.preventDefault();
      navigate(element.dataset.route);
    });
  });
  document.querySelectorAll('[data-role]').forEach((button) => {
    button.addEventListener('click', () => {
      try {
        localStorage.setItem(ROLE_KEY, button.dataset.role);
      } catch (error) {
        toast('Your role choice could not be saved in this browser. Please try again.', 'error');
        return;
      }
      navigate('/onboarding/profile');
    });
  });
  document.querySelector('#child-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'child'));
  document.querySelector('#parent-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'parent'));
  document.querySelector('#tutor-profile-form')?.addEventListener('submit', (event) => handleProfileSubmit(event, 'tutor'));
  document.querySelector('[data-onboarding-sign-out]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'Signing out…';
    try {
      const result = await signOutAccount();
      navigate('/onboarding/welcome');
      toast(result.activityEmailError ? `You have signed out. ${result.activityEmailError}` : 'You have signed out.', result.activityEmailError ? 'error' : 'status');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'You could not be signed out. Please try again.';
      if (message.startsWith('Signed out on this device,')) {
        navigate('/onboarding/welcome');
      } else {
        button.removeAttribute('aria-disabled');
        button.textContent = 'Sign out';
      }
      toast(message, 'error');
    }
  });
  const searchButton = document.querySelector('[data-culture-search]');
  searchButton?.addEventListener('click', () => {
    const search = document.querySelector('#culture-search');
    const expanded = searchButton.getAttribute('aria-expanded') === 'true';
    searchButton.setAttribute('aria-expanded', String(!expanded));
    search.classList.toggle('hidden', expanded);
    if (!expanded) search.querySelector('input').focus();
    else search.querySelector('input').value = '';
    document.querySelectorAll('[data-culture-card]').forEach((card) => { card.hidden = false; });
  });
  document.querySelector('#culture-search input')?.addEventListener('input', (event) => {
    const query = event.currentTarget.value.trim().toLocaleLowerCase();
    document.querySelectorAll('[data-culture-card]').forEach((card) => {
      card.hidden = !card.textContent.toLocaleLowerCase().includes(query);
    });
  });
}

async function render() {
  const renderId = ++activeRender;
  window.clearTimeout(splashTimeout);
  clearWelcomeMotion();
  const path = routeFromLocation();
  if (path === '/onboarding/splash') splashScreen();
  else if (path === '/onboarding/welcome') welcomeScreen();
  else if (path === '/onboarding/wizard/language') wizardLanguageScreen();
  else if (path === '/onboarding/wizard/proficiency') wizardProficiencyScreen();
  else if (path === '/onboarding/wizard/goal') wizardGoalScreen();
  else if (path === '/onboarding/role') roleScreen();
  else if (path === '/onboarding/profile') profileScreen();
  else if (path === '/dashboard/child') await dashboardScreen(renderId);
  else if (path === '/dashboard/parent' || path === '/dashboard/tutor') await dashboardScreen(renderId);
  else if (path === '/learn') await learnScreen(renderId);
  else if (path === '/explore') exploreScreen();
  else if (path === '/profile') await profileScreenApp(renderId);
  else {
    history.replaceState({}, '', `${window.location.pathname}#/onboarding/welcome`);
    welcomeScreen();
  }
  if (renderId !== activeRender) return;
  bindGlobalEvents();
  main.focus({ preventScroll: true });
}

window.addEventListener('popstate', render);

async function start() {
  if (isSupabaseConfigured) {
    try {
      await restoreAuthSession();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Your saved sign-in session could not be restored.', 'error');
    }
  }
  const user = getCurrentUser();
  if (user?.role && routeFromLocation().startsWith('/onboarding/')) {
    if (user.role === 'parent') {
      window.location.replace('/parents.html#/parent-dashboard');
      return;
    }
    if (user.role === 'educator' || user.role === 'tutor') {
      window.location.replace('/educator-portal.html#/tutor-dashboard');
      return;
    }
    if (user.role === 'adult') {
      window.location.replace('/learner-portal.html');
      return;
    }
    if (user.role === 'child') {
      navigate('/dashboard/child');
      return;
    }
  }
  await render();
}

void start();
