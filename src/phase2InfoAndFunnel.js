/**
 * Idilewa Phase 2 — Zero-Distraction Landing Funnel, Linear Onboarding Wizard
 * & In-Shell Info Views (About Ìdíléwa, FAQ, Pricing)
 *
 * Keeps 100% of existing educational data, billing catalog, and FAQ knowledge.
 * Uses strictly --p1-* derived CSS classes and /src/v5Assets.js artwork.
 */

import {
  createAnimatedMascotMarkup,
  createLanguageEmblemSvg,
  setAnimatedMascotState,
} from './mascotCompanion.js';
import { V5_ASSETS, v5Img } from './v5Assets.js';
import { playCelebrateFanfare, playTapPop } from './uiSoundEffects.js';
import { faqCategories, faqEntries } from './faqKnowledge.js';
import {
  BILLING_CATALOG,
  CURRENCIES,
  formatMoney,
  getCurrency,
  getPriceMinorUnits,
} from './billingCatalog.js';

const ONBOARDING_KEY = 'idilewa_onboarding_complete';
const ONBOARDING_PREFS_KEY = 'idilewa-onboarding-preferences';
const APP_LANG_KEY = 'idilewa-app-language';
const SITE_LANG_KEY = 'idilewa-site-language';
const INTRO_SEEN_KEY = 'idilewa_intro_seen';
const CURRENCY_STORAGE_KEY = 'idilewa-currency';

const WIZARD_LANGUAGES = [
  { code: 'yo', appName: 'Yorùbá', label: 'Yorùbá', greeting: 'Ẹ Káàbọ̀!', speechLang: 'yo-NG', note: 'Àṣà, oríkì & òwe' },
  { code: 'ig', appName: 'Igbo', label: 'Igbo', greeting: 'Nnọọ!', speechLang: 'ig-NG', note: 'Asụsụ na omenala' },
  { code: 'ha', appName: 'Hausa', label: 'Hausa', greeting: 'Barka Da Zuwa!', speechLang: 'ha-NG', note: 'Harshe da al’ada' },
  { code: 'sw', appName: 'Swahili', label: 'Kiswahili', greeting: 'Karibu!', speechLang: 'sw-KE', note: 'Lugha na utamaduni' },
];

const SITE_LANG_COPY = {
  en: {
    siteLangLabel: 'Site Language',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Learn Yorùbá, Igbo, Hausa, And Kiswahili Through Bite-Sized Daily Lessons, Heritage Stories, And Interactive Code.',
    mascotWelcome: 'Ẹ Káàbọ̀! Ready To Speak With Confidence?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Create A Family Or Tutor Account',
  },
  yo: {
    siteLangLabel: 'Èdè Ojú Òpó',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Kọ́ Yorùbá, Igbo, Hausa, àti Kiswahili pẹ̀lú ẹ̀kọ́ ojoojúmọ́, ìtàn, àti eré kóòdù.',
    mascotWelcome: 'Ẹ káàbọ̀! Ṣé o ti ṣetán láti bẹ̀rẹ̀?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Ṣẹ̀dá àkántì ẹbí tàbí olùkọ́',
  },
  ig: {
    siteLangLabel: 'Asụsụ Saịtị',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Mụta Yorùbá, Igbo, Hausa, na Kiswahili site na nkuzi kwa ụbọchị, akụkọ, na koodu.',
    mascotWelcome: 'Nnọọ! Ị dịla njikere ịmalite?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Mepụta akaụntụ ezinụlọ ma ọ bụ onye nkuzi',
  },
  ha: {
    siteLangLabel: 'Harshen Shafi',
    heroTitle: 'Our Language. Our Future.',
    heroSubtitle: 'Koyi Yorùbá, Igbo, Hausa, da Kiswahili ta hanyar darussa, labarai, da wasannin lamba.',
    mascotWelcome: 'Barka da zuwa! Ka shirya farawa?',
    getStarted: 'Get Started',
    haveAccount: 'I Already Have An Account',
    familyLink: 'Buɗe asusun iyali ko malami',
  },
  sw: {
    siteLangLabel: 'Lugha Ya Tovuti',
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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function speakSample(text, speechLang, buttonEl = null) {
  if (buttonEl) {
    buttonEl.classList.add('is-speaking');
    window.setTimeout(() => buttonEl.classList.remove('is-speaking'), 900);
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = speechLang;
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  } catch {
    /* silent fallback on unsupported devices */
  }
}

function loadPrefs() {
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

function savePrefs(prefs) {
  try {
    localStorage.setItem(ONBOARDING_PREFS_KEY, JSON.stringify({
      ...prefs,
      updatedAt: new Date().toISOString(),
    }));
    localStorage.setItem(SITE_LANG_KEY, prefs.siteLanguage);
    const chosen = WIZARD_LANGUAGES.find((l) => l.code === prefs.language);
    if (chosen) localStorage.setItem(APP_LANG_KEY, chosen.appName);
  } catch {
    /* ignore storage errors */
  }
}

function readInitialCurrency() {
  try {
    const stored = localStorage.getItem(CURRENCY_STORAGE_KEY) || '';
    const match = getCurrency(stored);
    return match ? match.code : 'GBP';
  } catch {
    return 'GBP';
  }
}

function wizardHeaderMarkup(step) {
  const ratio = Math.min(1, Math.max(0.16, step / 3));
  return `<header class="p2-wizard-header">
    <button type="button" class="p1-wizard__back" data-p2-back aria-label="Go back">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
    </button>
    <div class="p1-progress-track" role="progressbar" aria-label="Onboarding progress" aria-valuemin="1" aria-valuemax="3" aria-valuenow="${step}">
      <span class="p1-progress-fill" style="--p1-progress:${ratio}"></span>
    </div>
  </header>`;
}

export function initPhase2FunnelAndInfo({
  onStartStageOne = () => {},
  onSelectLanguage = () => {},
  onOpenView = () => {},
} = {}) {
  const main = document.getElementById('main');
  let prefs = loadPrefs();
  let funnelStep = 'landing'; // 'landing' | 'language' | 'proficiency' | 'goal'
  let launchTimer = 0;

  /* ---------------------------------------------------------------- */
  /* 1. Zero-Distraction Landing Funnel & 3-Step Onboarding Wizard     */
  /* ---------------------------------------------------------------- */

  let overlay = document.getElementById('p2FunnelOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'p2FunnelOverlay';
    overlay.className = 'p2-funnel-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Welcome to Ìdíléwa');
    document.body.append(overlay);
  }

  function closeFunnel() {
    window.clearTimeout(launchTimer);
    overlay.hidden = true;
    document.body.classList.remove('p2-funnel-open');
    document.getElementById('p2LaunchToast')?.remove();
  }

  function openFunnel(step = 'landing') {
    prefs = loadPrefs();
    funnelStep = step;
    overlay.hidden = false;
    document.body.classList.add('p2-funnel-open');
    renderFunnel();
    overlay.scrollTop = 0;
  }

  function finishAndLaunchStageOne(chosenGoalMinutes) {
    const chosen = WIZARD_LANGUAGES.find((l) => l.code === prefs.language) || WIZARD_LANGUAGES[0];
    prefs.dailyGoalMinutes = chosenGoalMinutes;
    prefs.completedAt = new Date().toISOString();
    savePrefs(prefs);
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
      localStorage.setItem(INTRO_SEEN_KEY, 'true');
      localStorage.setItem(APP_LANG_KEY, chosen.appName);
    } catch {
      /* ignore */
    }
    onSelectLanguage(chosen.appName);

    const mascot = overlay.querySelector('#p2WizardMascot');
    if (mascot) {
      setAnimatedMascotState(mascot, 'jump', `${chosen.greeting} Let's start Stage 1!`);
      window.setTimeout(() => {
        setAnimatedMascotState(mascot, 'celebrate', `${chosenGoalMinutes} min/day locked in — off we go!`);
      }, 280);
    }
    playCelebrateFanfare();

    document.getElementById('p2LaunchToast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'p2LaunchToast';
    toast.className = 'p2-launch-toast';
    toast.innerHTML = `<div class="p2-launch-toast__card" role="status" aria-live="polite">
      ${createAnimatedMascotMarkup({
        id: 'p2LaunchMascot',
        state: 'celebrate',
        size: 'lg',
        layout: 'stack',
        src: V5_ASSETS.journey.sm,
        label: 'Celebrating your first lesson launch',
      })}
      <h2>${escapeHtml(chosen.greeting)} You’re all set!</h2>
      <p>${escapeHtml(chosen.label)} · ${chosenGoalMinutes}m daily goal · Opening Stage 1…</p>
    </div>`;
    document.body.append(toast);

    window.clearTimeout(launchTimer);
    launchTimer = window.setTimeout(() => {
      closeFunnel();
      onStartStageOne(chosen.appName);
    }, 1050);
  }

  function renderLanding() {
    const copy = SITE_LANG_COPY[prefs.siteLanguage] || SITE_LANG_COPY.en;
    overlay.innerHTML = `<section class="p1-landing" data-p1-root aria-label="Ìdíléwa welcome">
      <header class="p1-landing__header">
        <a class="p1-landing__brand" href="/" aria-label="Ìdíléwa home" data-p2-skip-home>
          <img src="/assets/idilewa-mark.png" alt="" width="34" height="34">
          <strong>Ìdíléwa</strong>
        </a>
        <label class="p1-site-lang" for="p2SiteLanguage">
          <span class="p1-site-lang__label">${escapeHtml(copy.siteLangLabel)}</span>
          <select id="p2SiteLanguage" class="p1-site-lang__select" aria-label="Site language">
            <option value="en"${prefs.siteLanguage === 'en' ? ' selected' : ''}>English</option>
            <option value="yo"${prefs.siteLanguage === 'yo' ? ' selected' : ''}>Yorùbá</option>
            <option value="ig"${prefs.siteLanguage === 'ig' ? ' selected' : ''}>Igbo</option>
            <option value="ha"${prefs.siteLanguage === 'ha' ? ' selected' : ''}>Hausa</option>
            <option value="sw"${prefs.siteLanguage === 'sw' ? ' selected' : ''}>Kiswahili</option>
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
              id: 'p2LandingMascot',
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
            <button type="button" class="p1-btn p1-btn--primary" id="p2GetStartedBtn">${escapeHtml(copy.getStarted)}</button>
            <a class="p1-btn p1-btn--secondary" href="/login">${escapeHtml(copy.haveAccount)}</a>
          </div>
          <p class="p1-landing__aux">
            <a href="/onboarding.html#/onboarding/role">${escapeHtml(copy.familyLink)}</a>
          </p>
        </div>
      </div>

      <div class="p1-lang-strip-wrap">
        <div class="p1-lang-strip" role="list" aria-label="Choose a language to start">
          ${WIZARD_LANGUAGES.map((lang) => `
            <button type="button" role="listitem" class="p1-lang-chip" data-p2-strip-lang="${lang.code}" aria-label="Start learning ${escapeHtml(lang.label)}">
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

    const mascot = overlay.querySelector('#p2LandingMascot');
    window.setTimeout(() => {
      if (mascot && mascot.isConnected) setAnimatedMascotState(mascot, 'idle');
    }, 900);

    overlay.querySelector('#p2SiteLanguage')?.addEventListener('change', (event) => {
      const next = event.currentTarget.value;
      prefs.siteLanguage = SITE_LANG_COPY[next] ? next : 'en';
      savePrefs(prefs);
      playTapPop();
      renderLanding();
    });

    overlay.querySelector('#p2GetStartedBtn')?.addEventListener('click', () => {
      playTapPop();
      funnelStep = 'language';
      renderFunnel();
      overlay.scrollTop = 0;
    });

    overlay.querySelector('[data-p2-skip-home]')?.addEventListener('click', (event) => {
      event.preventDefault();
      playTapPop();
      closeFunnel();
    });

    overlay.querySelectorAll('[data-p2-strip-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-p2-strip-lang');
        if (!code) return;
        playTapPop();
        prefs.language = code;
        savePrefs(prefs);
        const picked = WIZARD_LANGUAGES.find((l) => l.code === code);
        if (picked) onSelectLanguage(picked.appName);
        funnelStep = 'proficiency';
        renderFunnel();
        overlay.scrollTop = 0;
      });
    });
  }

  function renderStepLanguage() {
    overlay.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 1: Choose language">
      ${wizardHeaderMarkup(1)}
      <div class="p1-wizard__body">
        <div class="p1-wizard__intro">
          ${createAnimatedMascotMarkup({
            id: 'p2WizardMascot',
            state: 'encourage',
            size: 'sm',
            src: V5_ASSETS.vocabulary.sm,
            message: 'Which African language would you like to learn first?',
            label: 'Ìdíléwa language guide',
          })}
          <h1 class="p1-wizard__title">I want to learn…</h1>
        </div>
        <div class="p1-wizard__grid p1-wizard__grid--langs" role="radiogroup" aria-label="Select language">
          ${WIZARD_LANGUAGES.map((lang) => {
            const selected = prefs.language === lang.code;
            return `<div class="p1-tile p1-option${selected ? ' is-selected' : ''}" role="radio" tabindex="0" aria-checked="${selected}" data-p2-lang="${lang.code}">
              ${createLanguageEmblemSvg(lang.code)}
              <span class="p1-option__meta">
                <strong>${escapeHtml(lang.label)}</strong>
                <small>${escapeHtml(lang.greeting)} · ${escapeHtml(lang.note)}</small>
              </span>
              <button type="button" class="p1-option__listen" data-p2-speak="${escapeHtml(lang.greeting)}" data-p2-speak-lang="${lang.speechLang}" aria-label="Hear ${escapeHtml(lang.label)} pronunciation">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>
              </button>
            </div>`;
          }).join('')}
        </div>
      </div>
      <footer class="p1-wizard__footer">
        <div class="p1-wizard__footer-inner">
          <span class="p1-wizard__hint">Tap the speaker icon to hear each greeting.</span>
          <button type="button" class="p1-btn p1-btn--primary p1-wizard__cta" id="p2LangNext">CONTINUE</button>
        </div>
      </footer>
    </section>`;

    const mascot = overlay.querySelector('#p2WizardMascot');
    const selectLang = (code) => {
      prefs.language = code;
      savePrefs(prefs);
      playTapPop();
      overlay.querySelectorAll('[data-p2-lang]').forEach((node) => {
        const isSelected = node.getAttribute('data-p2-lang') === code;
        node.classList.toggle('is-selected', isSelected);
        node.setAttribute('aria-checked', String(isSelected));
      });
      const picked = WIZARD_LANGUAGES.find((l) => l.code === code);
      if (picked) {
        onSelectLanguage(picked.appName);
        setAnimatedMascotState(mascot, 'celebrate', `${picked.greeting} Wonderful choice!`);
      }
    };

    overlay.querySelector('[data-p2-back]')?.addEventListener('click', () => {
      playTapPop();
      funnelStep = 'landing';
      renderFunnel();
    });

    overlay.querySelectorAll('[data-p2-lang]').forEach((node) => {
      node.addEventListener('click', (event) => {
        if (event.target instanceof Element && event.target.closest('[data-p2-speak]')) return;
        selectLang(node.getAttribute('data-p2-lang'));
      });
      node.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectLang(node.getAttribute('data-p2-lang'));
        }
      });
    });

    overlay.querySelectorAll('[data-p2-speak]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        speakSample(btn.getAttribute('data-p2-speak') || '', btn.getAttribute('data-p2-speak-lang') || 'yo-NG', btn);
      });
    });

    overlay.querySelector('#p2LangNext')?.addEventListener('click', () => {
      playTapPop();
      savePrefs(prefs);
      funnelStep = 'proficiency';
      renderFunnel();
      overlay.scrollTop = 0;
    });
  }

  function renderStepProficiency() {
    const chosen = WIZARD_LANGUAGES.find((l) => l.code === prefs.language) || WIZARD_LANGUAGES[0];
    overlay.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 2: Proficiency level">
      ${wizardHeaderMarkup(2)}
      <div class="p1-wizard__body">
        <div class="p1-wizard__intro">
          <div class="p2-wizard-companion">
            ${createAnimatedMascotMarkup({
              id: 'p2WizardMascot',
              state: 'encourage',
              size: 'sm',
              src: V5_ASSETS.academy.sm,
              message: `How much ${chosen.label} do you already know?`,
              label: 'Ìdíléwa companion asking your starting level',
            })}
          </div>
          <h1 class="p1-wizard__title">Tell us your starting level</h1>
        </div>
        <div class="p1-wizard__grid" role="radiogroup" aria-label="Select proficiency level">
          ${WIZARD_PROFICIENCY.map((opt) => {
            const selected = prefs.proficiency === opt.id;
            return `<button type="button" class="p1-tile p1-option${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-p2-level="${opt.id}">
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
          <span class="p1-wizard__hint">We’ll tailor Stage 1 right to your pace.</span>
          <button type="button" class="p1-btn p1-btn--primary p1-wizard__cta" id="p2LevelNext"${prefs.proficiency ? '' : ' disabled'}>CONTINUE</button>
        </div>
      </footer>
    </section>`;

    const mascot = overlay.querySelector('#p2WizardMascot');
    const nextBtn = overlay.querySelector('#p2LevelNext');

    overlay.querySelector('[data-p2-back]')?.addEventListener('click', () => {
      playTapPop();
      funnelStep = 'language';
      renderFunnel();
    });

    overlay.querySelectorAll('[data-p2-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-p2-level');
        prefs.proficiency = id;
        savePrefs(prefs);
        playTapPop();
        overlay.querySelectorAll('[data-p2-level]').forEach((node) => {
          const isSelected = node.getAttribute('data-p2-level') === id;
          node.classList.toggle('is-selected', isSelected);
          node.setAttribute('aria-checked', String(isSelected));
        });
        if (nextBtn) nextBtn.disabled = false;
        setAnimatedMascotState(mascot, 'celebrate', 'Awesome! One last quick pick.');
      });
    });

    nextBtn?.addEventListener('click', () => {
      if (!prefs.proficiency) return;
      playTapPop();
      funnelStep = 'goal';
      renderFunnel();
      overlay.scrollTop = 0;
    });
  }

  function renderStepGoal() {
    const chosen = WIZARD_LANGUAGES.find((l) => l.code === prefs.language) || WIZARD_LANGUAGES[0];
    overlay.innerHTML = `<section class="p1-wizard" data-p1-root aria-label="Step 3: Age group and daily goal">
      ${wizardHeaderMarkup(3)}
      <div class="p1-wizard__body">
        <div class="p1-wizard__intro">
          ${createAnimatedMascotMarkup({
            id: 'p2WizardMascot',
            state: 'idle',
            size: 'sm',
            src: V5_ASSETS.journey.sm,
            message: 'Pick an age group, then tap a daily goal to jump right into Stage 1!',
            label: 'Ìdíléwa companion ready to launch Stage 1',
          })}
          <h1 class="p1-wizard__title">Age group &amp; daily goal</h1>
        </div>

        <p class="p1-wizard__section-label">Age group</p>
        <div class="p2-age-grid" role="radiogroup" aria-label="Select age group">
          ${WIZARD_AGE_GROUPS.map((group) => {
            const selected = prefs.ageGroup === group.id;
            return `<button type="button" class="p1-tile p2-age-tile${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-p2-age="${group.id}">
              <strong>${escapeHtml(group.label)}</strong>
              <small>${escapeHtml(group.detail)}</small>
            </button>`;
          }).join('')}
        </div>

        <p class="p1-wizard__section-label">Tap your daily goal to start ${escapeHtml(chosen.label)} Stage 1</p>
        <div class="p2-goal-grid" role="group" aria-label="Choose daily goal">
          ${WIZARD_GOALS.map((goal) => {
            const selected = Number(prefs.dailyGoalMinutes) === goal.minutes;
            return `<button type="button" class="p1-tile p2-goal-card${selected ? ' is-selected' : ''}" data-p2-goal="${goal.minutes}">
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

    const mascot = overlay.querySelector('#p2WizardMascot');

    overlay.querySelector('[data-p2-back]')?.addEventListener('click', () => {
      playTapPop();
      funnelStep = 'proficiency';
      renderFunnel();
    });

    overlay.querySelectorAll('[data-p2-age]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-p2-age');
        prefs.ageGroup = id;
        savePrefs(prefs);
        playTapPop();
        overlay.querySelectorAll('[data-p2-age]').forEach((node) => {
          const isSelected = node.getAttribute('data-p2-age') === id;
          node.classList.toggle('is-selected', isSelected);
          node.setAttribute('aria-checked', String(isSelected));
        });
        setAnimatedMascotState(mascot, 'encourage', 'Great! Tap Casual, Regular, or Serious to jump straight into Stage 1.');
      });
    });

    overlay.querySelectorAll('[data-p2-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const minutes = Number(btn.getAttribute('data-p2-goal')) || 10;
        overlay.querySelectorAll('[data-p2-goal]').forEach((node) => {
          node.classList.toggle('is-selected', node === btn);
          node.disabled = true;
        });
        finishAndLaunchStageOne(minutes);
      });
    });
  }

  function renderFunnel() {
    if (funnelStep === 'language') renderStepLanguage();
    else if (funnelStep === 'proficiency') renderStepProficiency();
    else if (funnelStep === 'goal') renderStepGoal();
    else renderLanding();
  }

  /* ---------------------------------------------------------------- */
  /* 2. In-Shell Info View: About Ìdíléwa                             */
  /* ---------------------------------------------------------------- */

  function buildAboutView() {
    if (!main || document.getElementById('appAboutView')) return;
    const sec = document.createElement('section');
    sec.id = 'appAboutView';
    sec.className = 'hidden p2-info-view';
    sec.setAttribute('data-p1-root', '');
    sec.setAttribute('aria-label', 'About Ìdíléwa');
    sec.innerHTML = `
      <div class="p2-info-back-row">
        <button type="button" class="p2-info-back" data-app-goto="appMoreView">← Back to More</button>
      </div>
      <div class="p2-info-hero">
        <div>
          <p class="p2-info-hero__kicker">About Ìdíléwa</p>
          <h1 class="p2-info-hero__title">Rooted in heritage. Powered by innovation.</h1>
          <p class="p2-info-hero__lead">Ìdíléwa brings Yorùbá, Igbo, Hausa, and Kiswahili together with storytelling, live mentorship, and bilingual coding so every learner grows up proud of their voice.</p>
        </div>
        <div class="p2-info-hero__art">${v5Img('about', { alt: 'Ìdíléwa heritage and modern learning', sizes: '360px' })}</div>
      </div>

      <h2 class="p2-info-section-title">What makes Ìdíléwa different</h2>
      <div class="p2-pillar-grid">
        <article class="p2-pillar-card">
          <div class="p2-pillar-card__art">${v5Img('coding', { alt: 'Young learner coding in an African language', sizes: '320px' })}</div>
          <div class="p2-pillar-card__body">
            <h3>Tech-Driven</h3>
            <p>Bilingual coding quests, interactive games, and crisp audio feedback turn daily practice into real computational thinking.</p>
          </div>
        </article>
        <article class="p2-pillar-card">
          <div class="p2-pillar-card__art">${v5Img('discover', { alt: 'Learners exploring accessible mobile-first lessons', sizes: '320px' })}</div>
          <div class="p2-pillar-card__body">
            <h3>Accessible</h3>
            <p>Built mobile-first with bite-sized 5-minute stages, offline-ready tools, and welcoming pathways for kids, teens, and adults.</p>
          </div>
        </article>
        <article class="p2-pillar-card">
          <div class="p2-pillar-card__art">${v5Img('heritage', { alt: 'Families sharing proverbs and heritage stories', sizes: '320px' })}</div>
          <div class="p2-pillar-card__body">
            <h3>Preserve Heritage</h3>
            <p>Authentic diacritics, tone marks, Oríkì, and proverbs connect learners across generations and the global diaspora.</p>
          </div>
        </article>
      </div>

      <div class="p2-mission-grid">
        <article class="p2-mission-card">
          <h3>Our Mission</h3>
          <p>To make African languages joyful, practical, and unforgettable through play, storytelling, and modern technology.</p>
        </article>
        <article class="p2-mission-card">
          <h3>Our Vision</h3>
          <p>A generation that codes, creates, and leads with confidence in both their mother tongue and the global digital world.</p>
        </article>
      </div>

      <div class="p2-info-cta-card">
        <div>
          <h3>Ready to explore your first stage?</h3>
          <p>Jump straight into the Language Academy with no signup wall.</p>
        </div>
        <div class="p2-info-cta-actions">
          <button type="button" class="p1-btn p1-btn--primary" data-p2-open-stage1>Start Stage 1</button>
          <button type="button" class="p1-btn p1-btn--secondary" data-app-goto="appFaqView">Read FAQ</button>
        </div>
      </div>
    `;
    main.append(sec);
    sec.querySelector('[data-p2-open-stage1]')?.addEventListener('click', () => {
      playTapPop();
      onStartStageOne();
    });
  }

  /* ---------------------------------------------------------------- */
  /* 3. In-Shell Info View: FAQ (Spring Accordion Drawers)             */
  /* ---------------------------------------------------------------- */

  function buildFaqView() {
    if (!main || document.getElementById('appFaqView')) return;
    const sec = document.createElement('section');
    sec.id = 'appFaqView';
    sec.className = 'hidden p2-info-view';
    sec.setAttribute('data-p1-root', '');
    sec.setAttribute('aria-label', 'Frequently asked questions');
    sec.innerHTML = `
      <div class="p2-info-back-row">
        <button type="button" class="p2-info-back" data-app-goto="appMoreView">← Back to More</button>
      </div>
      <div class="p2-info-hero">
        <div>
          <p class="p2-info-hero__kicker">Help &amp; FAQ</p>
          <h1 class="p2-info-hero__title">Questions learners &amp; families ask</h1>
          <p class="p2-info-hero__lead">Filter by topic or search for lessons, coding games, heritage stories, tutors, safety, and plans.</p>
        </div>
        <div class="p2-info-hero__art">${v5Img('faq', { alt: 'Ìdíléwa help and FAQ guide', sizes: '360px' })}</div>
      </div>

      <div class="p2-faq-controls">
        <input type="search" class="p2-faq-search" id="p2FaqSearch" placeholder="Search questions (e.g. Yorùbá, coding, parents, plans)…" aria-label="Search FAQ">
        <div class="p2-faq-tabs" role="tablist" aria-label="FAQ categories">
          ${faqCategories.map((cat, index) => `
            <button type="button" role="tab" class="p2-faq-tab${index === 0 ? ' is-active' : ''}" aria-selected="${index === 0}" data-p2-faq-cat="${index}">${escapeHtml(cat)}</button>
          `).join('')}
        </div>
      </div>

      <div class="p2-faq-list" id="p2FaqList" aria-live="polite"></div>

      <div class="p2-info-cta-card">
        <div>
          <h3>Still have a question?</h3>
          <p>Reach out at hello@idilewa.com or support@idilewa.com anytime.</p>
        </div>
        <div class="p2-info-cta-actions">
          <a class="p1-btn p1-btn--secondary" href="/faq.html">Full FAQ page</a>
          <button type="button" class="p1-btn p1-btn--primary" data-app-goto="appPricingView">View Pricing</button>
        </div>
      </div>
    `;
    main.append(sec);

    let activeCategory = 0;
    let query = '';
    const listEl = sec.querySelector('#p2FaqList');

    function renderFaqList() {
      if (!listEl) return;
      const needle = query.trim().toLowerCase();
      const matches = faqEntries.filter(([q, a, catIndex]) => {
        if (activeCategory !== 0 && catIndex !== activeCategory) return false;
        if (!needle) return true;
        return q.toLowerCase().includes(needle) || a.toLowerCase().includes(needle) || (faqCategories[catIndex] || '').toLowerCase().includes(needle);
      });

      if (!matches.length) {
        listEl.innerHTML = `<div class="p2-faq-empty">No answers matched “${escapeHtml(query)}”. Try another word or switch back to All.</div>`;
        return;
      }

      listEl.innerHTML = matches.map(([q, a, catIndex], idx) => `
        <article class="p2-faq-item${idx === 0 && !needle && activeCategory === 0 ? ' is-open' : ''}">
          <button type="button" class="p2-faq-trigger" aria-expanded="${idx === 0 && !needle && activeCategory === 0 ? 'true' : 'false'}">
            <span class="p2-faq-trigger__meta">
              <span class="p2-faq-trigger__cat">${escapeHtml(faqCategories[catIndex] || 'General')}</span>
              <span>${escapeHtml(q)}</span>
            </span>
            <span class="p2-faq-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="p2-faq-panel">
            <div class="p2-faq-panel__inner">
              <p>${escapeHtml(a)}</p>
            </div>
          </div>
        </article>
      `).join('');

      listEl.querySelectorAll('.p2-faq-trigger').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = btn.closest('.p2-faq-item');
          if (!item) return;
          const nextOpen = !item.classList.contains('is-open');
          playTapPop();
          item.classList.toggle('is-open', nextOpen);
          btn.setAttribute('aria-expanded', String(nextOpen));
        });
      });
    }

    sec.querySelectorAll('[data-p2-faq-cat]').forEach((tab) => {
      tab.addEventListener('click', () => {
        activeCategory = Number(tab.getAttribute('data-p2-faq-cat')) || 0;
        playTapPop();
        sec.querySelectorAll('[data-p2-faq-cat]').forEach((node) => {
          const isActive = node === tab;
          node.classList.toggle('is-active', isActive);
          node.setAttribute('aria-selected', String(isActive));
        });
        renderFaqList();
      });
    });

    sec.querySelector('#p2FaqSearch')?.addEventListener('input', (event) => {
      query = event.currentTarget.value || '';
      renderFaqList();
    });

    renderFaqList();
  }

  /* ---------------------------------------------------------------- */
  /* 4. In-Shell Info View: Pricing (Live Billing Catalog)             */
  /* ---------------------------------------------------------------- */

  function buildPricingView() {
    if (!main || document.getElementById('appPricingView')) return;
    const sec = document.createElement('section');
    sec.id = 'appPricingView';
    sec.className = 'hidden p2-info-view';
    sec.setAttribute('data-p1-root', '');
    sec.setAttribute('aria-label', 'Ìdíléwa plans and pricing');

    let period = 'monthly';
    let currency = readInitialCurrency();

    sec.innerHTML = `
      <div class="p2-info-back-row">
        <button type="button" class="p2-info-back" data-app-goto="appMoreView">← Back to More</button>
      </div>
      <div class="p2-info-hero">
        <div>
          <p class="p2-info-hero__kicker">Plans &amp; Pricing</p>
          <h1 class="p2-info-hero__title">Start free. Grow with your family.</h1>
          <p class="p2-info-hero__lead">Begin with the full daily Learning Path for free, or choose Family or Premium options in your preferred currency.</p>
        </div>
        <div class="p2-info-hero__art">${v5Img('pricing', { alt: 'Ìdíléwa learning plans for individuals and families', sizes: '360px' })}</div>
      </div>

      <div class="p2-pricing-bar">
        <div class="p2-billing-toggle" role="group" aria-label="Billing cycle">
          <button type="button" class="p2-billing-btn is-active" data-p2-period="monthly" aria-pressed="true">Monthly</button>
          <button type="button" class="p2-billing-btn" data-p2-period="yearly" aria-pressed="false">Yearly</button>
        </div>
        <label class="p2-currency-wrap" for="p2CurrencySelect">
          <span>Currency</span>
          <select id="p2CurrencySelect" class="p2-currency-select" aria-label="Select currency">
            ${CURRENCIES.map((item) => `<option value="${item.code}"${item.code === currency ? ' selected' : ''}>${item.code} · ${escapeHtml(item.name)}</option>`).join('')}
          </select>
        </label>
      </div>

      <div class="p2-plan-grid" id="p2PlanGrid"></div>
      <p class="p2-pricing-note" id="p2CurrencyNote" hidden></p>

      <div class="p2-info-cta-card">
        <div>
          <h3>Try Stage 1 before creating a plan</h3>
          <p>Every visitor can jump straight into Yorùbá, Igbo, Hausa, or Kiswahili lessons right now.</p>
        </div>
        <div class="p2-info-cta-actions">
          <button type="button" class="p1-btn p1-btn--primary" data-p2-pricing-start>Start Learning Free</button>
          <a class="p1-btn p1-btn--secondary" href="/pricing.html">Full Pricing page</a>
        </div>
      </div>
    `;
    main.append(sec);

    const gridEl = sec.querySelector('#p2PlanGrid');
    const noteEl = sec.querySelector('#p2CurrencyNote');

    const PLAN_META = [
      {
        id: 'free',
        eyebrow: 'Everyone',
        featured: false,
        ctaLabel: 'Get started free',
        features: [
          '1 learner profile',
          'Basic language lessons',
          'Selected learning games',
          'Introductory reading activities',
          'Limited daily practice',
        ],
      },
      {
        id: 'family',
        eyebrow: 'Best for Families',
        featured: true,
        ctaLabel: 'Choose Family',
        features: [
          'Up to 3 learner profiles',
          'All Premium features',
          'Dedicated parent dashboard',
          'Individual progress reports',
          'Family tasks and rewards',
          'Priority support',
        ],
      },
      {
        id: 'premium',
        eyebrow: 'Deep Mastery',
        featured: false,
        ctaLabel: 'Choose Premium',
        features: [
          '1 learner profile',
          'All Free features',
          'All available languages',
          'Reading and pronunciation',
          'Advanced learning activities',
          'Personalised progress tracking',
          'Fair-use AI learning tools',
        ],
      },
    ];

    function renderPlans() {
      if (!gridEl) return;
      const periodLabel = period === 'yearly' ? 'year' : 'month';
      const meta = getCurrency(currency) || CURRENCIES[0];

      gridEl.innerHTML = PLAN_META.map((item) => {
        const plan = BILLING_CATALOG[item.id];
        if (!plan) return '';
        const amount = item.id === 'free' ? 0 : getPriceMinorUnits(item.id, period, meta.code);
        const priceText = amount === null ? '—' : formatMoney(amount, meta.code);
        const monthlyAmt = item.id === 'free' ? 0 : getPriceMinorUnits(item.id, 'monthly', meta.code);
        const yearlyAmt = item.id === 'free' ? 0 : getPriceMinorUnits(item.id, 'yearly', meta.code);
        const savingText = period === 'yearly' && monthlyAmt && yearlyAmt
          ? `Save ${formatMoney(Math.max(0, monthlyAmt * 12 - yearlyAmt), meta.code)} / year`
          : '';
        const href = item.id === 'free'
          ? `/kids-signup.html?plan=free&billing=${period}&currency=${meta.code}`
          : `/payment.html?plan=${item.id}&billing=${period}&currency=${meta.code}`;
        return `<article class="p2-plan-card${item.featured ? ' p2-plan-card--featured' : ''}">
          <div>
            <p class="p2-plan-card__eyebrow">${escapeHtml(item.eyebrow)}</p>
            <h2 class="p2-plan-card__name">${escapeHtml(plan.name)}</h2>
          </div>
          <div class="p2-plan-card__price">
            <strong>${escapeHtml(priceText)}</strong>
            <span>/ ${periodLabel}</span>
          </div>
          ${savingText ? `<p class="p2-plan-card__saving">${escapeHtml(savingText)}</p>` : ''}
          <ul class="p2-plan-card__list">
            ${item.features.map((feat) => `<li>${escapeHtml(feat)}</li>`).join('')}
          </ul>
          <a class="p1-btn ${item.featured ? 'p1-btn--primary' : 'p1-btn--secondary'} p2-plan-card__cta" href="${href}">${escapeHtml(item.ctaLabel)}</a>
        </article>`;
      }).join('');

      if (noteEl) {
        const needsUsdCharge = meta.chargeCurrency !== meta.code;
        noteEl.hidden = !needsUsdCharge;
        noteEl.textContent = needsUsdCharge
          ? 'Card payments in Nigerian naira are charged in US dollars at the current plan price.'
          : '';
      }
    }

    sec.querySelectorAll('[data-p2-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        period = btn.getAttribute('data-p2-period') === 'yearly' ? 'yearly' : 'monthly';
        playTapPop();
        sec.querySelectorAll('[data-p2-period]').forEach((node) => {
          const active = node === btn;
          node.classList.toggle('is-active', active);
          node.setAttribute('aria-pressed', String(active));
        });
        renderPlans();
      });
    });

    sec.querySelector('#p2CurrencySelect')?.addEventListener('change', (event) => {
      const next = getCurrency(event.currentTarget.value);
      if (!next) return;
      currency = next.code;
      try {
        localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
      } catch {
        /* ignore */
      }
      playTapPop();
      renderPlans();
    });

    sec.querySelector('[data-p2-pricing-start]')?.addEventListener('click', () => {
      playTapPop();
      onStartStageOne();
    });

    renderPlans();
  }

  // Mount in-shell Info Views immediately
  buildAboutView();
  buildFaqView();
  buildPricingView();

  // Tactile press feedback for overlay controls
  overlay.addEventListener('pointerdown', (event) => {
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

  return {
    openFunnel,
    openWizard: (langCode = '') => {
      if (langCode && WIZARD_LANGUAGES.some((l) => l.code === langCode)) {
        prefs.language = langCode;
        savePrefs(prefs);
        openFunnel('proficiency');
      } else {
        openFunnel('language');
      }
    },
    closeFunnel,
    isFunnelOpen: () => !overlay.hidden,
    openInfoView: (id) => {
      closeFunnel();
      onOpenView(id);
    },
  };
}
