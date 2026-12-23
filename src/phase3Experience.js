/**
 * Idilewa Phase 3 — Code Playground Quest Cards, Unified Game Arena Shell,
 * Ìjìròrò Tutor Chrome, Interactive Heritage Stories, Swipeable Learner
 * Stories Carousel & Live Tutorship Slide-Up Drawer
 *
 * ZERO-HARDCODED COLOR POLICY:
 * Zero hex codes, rgb()/rgba(), hsl() literals, or named CSS colors appear
 * in any inline style or SVG emitted by this module.
 */

import { createAnimatedMascotMarkup } from './mascotCompanion.js';
import {
  V5_ASSETS,
  V5_GAMES,
  V5_HERITAGE_DECK,
  V5_LEARNER_STORIES,
  V5_TUTORS,
} from './v5Assets.js';

const GAME_META = [
  { id: 'first', title: 'First Programme', emoji: '💻', accent: 'a', xp: '+20 XP', tips: ['Edit the message inside the input box.', 'Press Run code to see your programme output immediately.', 'Try greeting a friend in Yorùbá, Igbo, Hausa, or Kiswahili.', 'Open Game Words anytime to check coding vocabulary.'] },
  { id: 'orbit', title: 'Orbit Breaker', emoji: '🪐', accent: 'b', xp: '+30 XP', tips: ['Drag or move your pointer to steer the paddle.', 'Keep the glowing ball bouncing to clear every brick.', 'Pick Easy, Medium, Hard, or Expert before starting.', 'Listen for bounce cues and earn bonus arena points.'] },
  { id: 'seek', title: 'Hide & Seek', emoji: '🕵🏾', accent: 'd', xp: '+30 XP', tips: ['Move quietly between hiding spots to stay unseen.', 'Find all keys before the seeker catches you.', 'Watch patrol paths and time your dash carefully.', 'Higher difficulties speed up the seeker!'] },
  { id: 'fruit', title: 'Fruit Maths', emoji: '🍎', accent: 'c', xp: '+25 XP', tips: ['Count the colourful fruit shown on screen.', 'Select the matching answer before the timer runs out.', 'Switch languages to practise numbers in two languages.', 'Fast streaks build bonus points!'] },
  { id: 'science', title: 'Science Lab', emoji: '🧪', accent: 'b', xp: '+25 XP', tips: ['Read each everyday experiment scenario carefully.', 'Predict what will happen before tapping your answer.', 'Review the science explanation after each round.', 'Reminder: these are safe virtual lab simulations.'] },
  { id: 'chefs', title: 'Little Chefs', emoji: '👩🏾‍🍳', accent: 'c', xp: '+25 XP', tips: ['Memorise the recipe ingredients and order.', 'Tap each cooking step in the right sequence.', 'Watch out for timer pressure on Hard & Expert levels.', 'Reminder: virtual kitchen only — never use a real stove alone.'] },
  { id: 'adventure', title: 'Super Adventure', emoji: '🌟', accent: 'a', xp: '+35 XP', tips: ['Run, jump, and dodge obstacles across each stage.', 'Collect shining stars for higher scores.', 'Use keyboard arrows or on-screen touch controls.', 'Check Game Words to learn action verbs!'] },
  { id: 'mouse', title: 'Cat & Mouse Mischief', emoji: '🐭', accent: 'd', xp: '+30 XP', tips: ['Gather snacks quickly while dodging the cat.', 'Answer bilingual language prompts to escape tricky spots.', 'Plan corners carefully on higher difficulties.', 'Complete rounds to boost your Code Playground streak.'] },
  { id: 'pet', title: 'Little Pet Guardian', emoji: '🐶', accent: 'a', xp: '+25 XP', tips: ['Watch your pet’s comfort and protection meters.', 'Act quickly when reminders or hazards appear.', 'Learn care words in English and your chosen language.', 'Keep your guardian streak alive!'] },
  { id: 'zombie', title: 'Zombies Are Coming!', emoji: '🧟', accent: 'b', xp: '+35 XP', tips: ['Jump and dodge incoming waves cleanly.', 'Read and match language words for quick boosts.', 'Stay calm — timing beats frantic tapping.', 'Higher difficulty raises wave speed and XP!'] },
  { id: 'temple', title: 'Temple Escape Run', emoji: '🏛️', accent: 'c', xp: '+40 XP', tips: ['Jump over low barriers and slide under tall gates.', 'Collect temple treasures to maximise your run.', 'Watch ahead for rapid lane switches on Expert mode.', 'Challenge your best survival timer!'] },
];

const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Expert'];
const DIFF_KEY = 'idilewa-game-difficulty';
const STARS_KEY = 'idilewa-game-stars';

const GAME_WORDS = {
  'Yorùbá': [
    ['Play', 'Ṣeré'],
    ['Run', 'Ṣiṣẹ́'],
    ['Apple', 'Àpù'],
    ['Code', 'Kóòdù'],
    ['Change', 'Yí padà'],
    ['Message', 'Ìfiránṣẹ́'],
    ['Win', 'Ṣẹ́gun'],
    ['Star', 'Ìràwọ̀'],
    ['Jump', 'Fò'],
    ['Water', 'Omi'],
    ['Friend', 'Ọ̀rẹ́'],
  ],
  'Igbo': [
    ['Play', 'Gwuo egwu'],
    ['Run', 'Gbaa ọsọ'],
    ['Apple', 'Apụl'],
    ['Code', 'Koodu'],
    ['Change', 'Gbanwee'],
    ['Message', 'Ozi'],
    ['Win', 'Meri'],
    ['Star', 'Kpakpando'],
    ['Jump', 'Wụlie'],
    ['Water', 'Mmiri'],
    ['Friend', 'Enyi'],
  ],
  'Hausa': [
    ['Play', 'Wasa'],
    ['Run', 'Gudu'],
    ['Apple', 'Tuffa'],
    ['Code', 'Lambar kwamfuta'],
    ['Change', 'Canza'],
    ['Message', 'Saƙo'],
    ['Win', 'Ci nasara'],
    ['Star', 'Tauraro'],
    ['Jump', 'Tsalle'],
    ['Water', 'Ruwa'],
    ['Friend', 'Aboki'],
  ],
  'Swahili': [
    ['Play', 'Cheza'],
    ['Run', 'Kimbia / Endesha'],
    ['Apple', 'Tufaha'],
    ['Code', 'Msimbo'],
    ['Change', 'Badilisha'],
    ['Message', 'Ujumbe'],
    ['Win', 'Shinda'],
    ['Star', 'Nyota'],
    ['Jump', 'Ruka'],
    ['Water', 'Maji'],
    ['Friend', 'Rafiki'],
  ],
};

const HERITAGE_DECK = {
  'Yorùbá': {
    label: 'Yorùbá Etiquette & Wisdom',
    title: 'The Elder in the Market',
    lines: [
      {
        native: 'Àgbà kì í wà lọ́jà,',
        literal: 'An elder does not stay in the market,',
        idiomatic: 'Experienced people remain present and observant in community life.',
      },
      {
        native: 'kí orí ọmọ tuntun wọ́.',
        literal: 'while a newborn child’s head bends awkwardly.',
        idiomatic: 'So they gently step in to support and guide younger learners.',
      },
      {
        native: 'Ìbọ̀wọ̀ àti ìtọ́jú jẹ́ àpẹẹrẹ ọmọlúàbí.',
        literal: 'Respect and care are examples of good character.',
        idiomatic: 'Thoughtful conduct and helping others define true character.',
      },
    ],
    question: 'What does this saying encourage?',
    options: ['Ignoring newcomers', 'Community care & guidance', 'Walking alone'],
    answerIndex: 1,
    note: 'Usage and wording vary by family and region across Yorùbá communities.',
  },
  'Igbo': {
    label: 'Igbo Togetherness Wisdom',
    title: 'Strength of the Gathering',
    lines: [
      {
        native: 'Gịdịgịdị bụ ùgwù eze.',
        literal: 'A crowd gathered together is the dignity of a leader.',
        idiomatic: 'True strength and respect grow from unity and community support.',
      },
      {
        native: 'Igwe bụ ike.',
        literal: 'A multitude is strength.',
        idiomatic: 'Working together turns hard challenges into shared success.',
      },
      {
        native: 'Onye nwe mmadụ ka onye nwe ego.',
        literal: 'One who has people surpasses one who has money.',
        idiomatic: 'Kind relationships and community matter more than wealth alone.',
      },
    ],
    question: 'What gives strength according to this saying?',
    options: ['Unity & support', 'Staying silent', 'Working alone'],
    answerIndex: 0,
    note: 'Confirm local pronunciation and proverb usage with a fluent Igbo speaker.',
  },
  'Hausa': {
    label: 'Hausa Patience Wisdom',
    title: 'Medicine of the World',
    lines: [
      {
        native: 'Haƙuri maganin duniya.',
        literal: 'Patience is the medicine of the world.',
        idiomatic: 'Calm patience helps solve hard problems and keeps harmony.',
      },
      {
        native: 'Sannu sannu ba ta hana zuwa.',
        literal: 'Slowly, slowly does not stop arrival.',
        idiomatic: 'Steady small steps each day always bring you to your goal.',
      },
      {
        native: 'Hankali ke gani, ba ido kawai ba.',
        literal: 'Wisdom sees, not only the eyes.',
        idiomatic: 'Thoughtful listening helps us understand deeper meaning.',
      },
    ],
    question: 'What is praised in this expression?',
    options: ['Hurrying past others', 'Calm patience', 'Arguing loudly'],
    answerIndex: 1,
    note: 'Widely known Hausa expressions taught across everyday conversation.',
  },
  'Swahili': {
    label: 'Kiswahili Unity Wisdom',
    title: 'One Purpose Together',
    lines: [
      {
        native: 'Umoja ni nguvu,',
        literal: 'Unity is strength,',
        idiomatic: 'When people work together with one purpose, they achieve far more.',
      },
      {
        native: 'utengano ni udhaifu.',
        literal: 'division is weakness.',
        idiomatic: 'Standing apart makes small problems feel much harder.',
      },
      {
        native: 'Haraka haraka haina baraka.',
        literal: 'Hurry, hurry has no blessing.',
        idiomatic: 'Careful, patient practice beats rushing through a lesson.',
      },
    ],
    question: 'What does “Umoja ni nguvu” teach?',
    options: ['Working together brings strength', 'Speed beats care', 'Keep ideas secret'],
    answerIndex: 0,
    note: 'Kiswahili stress typically falls on the second-to-last syllable.',
  },
};

const TUTOR_PROFILES = {
  'Adé': {
    lang: 'Yorùbá',
    greeting: 'Ẹ káàbọ̀! What Yorùbá greeting, tone, or phrase shall we practise today?',
    samplePrompts: [
      { label: 'Morning greeting', reply: 'Try “Ẹ káàárọ̀” (eh KAH-ah-roh) for a respectful good morning!' },
      { label: 'Tone tip', reply: 'Yorùbá marks high (á), mid (a), and low (à) tones — they change meaning.' },
      { label: 'Family words', reply: 'Start with “ìyá” (mother), “bàbá” (father), and “ẹ̀gbọ́n” (older sibling).' },
    ],
    artIndex: 0,
  },
  'Nneka': {
    lang: 'Igbo',
    greeting: 'Nnọọ! Ready to practise natural Igbo greetings and everyday conversation?',
    samplePrompts: [
      { label: 'Warm welcome', reply: '“Nnọọ” means welcome! You can also ask “Kedu?” (How are you?).' },
      { label: 'Vowel harmony', reply: 'Igbo dots beneath ọ, ị, ụ help separate vowel groups smoothly.' },
      { label: 'Count to 3', reply: 'Let’s count: otù (1), àbụọ (2), àtọ (3). Well done!' },
    ],
    artIndex: 1,
  },
  'Sani': {
    lang: 'Hausa',
    greeting: 'Sannu! Let’s build beginner Hausa phrases step by step.',
    samplePrompts: [
      { label: 'Basic greeting', reply: 'Say “Sannu” (hello) or “Ina kwana?” (good morning, lit. how did you sleep?).' },
      { label: 'Polite thanks', reply: '“Na gode” means thank you — reply “Yauwa” or “Ba komai” (you’re welcome).' },
      { label: 'Daily goal', reply: 'Short 5-minute listening sessions build confident Hausa rhythm!' },
    ],
    artIndex: 2,
  },
  'Asha': {
    lang: 'Kiswahili',
    greeting: 'Karibu! Let’s practise friendly everyday Kiswahili together.',
    samplePrompts: [
      { label: 'Friendly hello', reply: 'Try “Habari?” (How are you?) and reply “Nzuri sana!” (Very good!).' },
      { label: 'Stress tip', reply: 'In Kiswahili, place gentle stress on the second-to-last syllable: ka-RI-bu.' },
      { label: 'Essential words', reply: 'Remember “Asante” (thank you), “Tafadhali” (please), and “Rafiki” (friend).' },
    ],
    artIndex: 3,
  },
};

const VOICE_CODES = {
  'Yorùbá': 'yo-NG',
  'Igbo': 'ig-NG',
  'Hausa': 'ha-NG',
  'Swahili': 'sw-KE',
};

const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

function normalizeLang(name) {
  const s = String(name || '').toLowerCase();
  if (s === 'igbo' || s === 'ig') return 'Igbo';
  if (s === 'hausa' || s === 'ha') return 'Hausa';
  if (s === 'swahili' || s === 'kiswahili' || s === 'sw') return 'Swahili';
  return 'Yorùbá';
}

function speakWord(text, lang) {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    const code = VOICE_CODES[lang] || 'en-US';
    u.lang = code;
    u.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* ignore */
  }
}

function readDifficultyMap() {
  try {
    return JSON.parse(localStorage.getItem(DIFF_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveDifficulty(gameId, diff) {
  try {
    const map = readDifficultyMap();
    map[gameId] = diff;
    localStorage.setItem(DIFF_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function readStarsMap() {
  try {
    return JSON.parse(localStorage.getItem(STARS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveStarsMap(map) {
  try {
    localStorage.setItem(STARS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function renderStarsHtml(count) {
  const safe = Math.max(0, Math.min(3, Number(count) || 0));
  return `<div class="p3-quest-stars" aria-label="${safe} of 3 progress stars">${
    [1, 2, 3].map((n) => `<span class="p3-quest-star${n <= safe ? ' is-earned' : ''}" aria-hidden="true">★</span>`).join('')
  }<span class="p3-quest-stars__label">${safe}/3</span></div>`;
}

function formatTimer(seconds) {
  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function initPhase3Experience(ctx = {}) {
  if (document.body?.dataset.p3Init === 'ready') return null;
  document.body.dataset.p3Init = 'ready';

  const getLang = () => normalizeLang(ctx.getLang?.() || window.__idAppBridge?.getLang?.() || 'Yorùbá');
  const getPoints = () => Number(ctx.getPoints?.() ?? 0);
  const getStreak = () => Number(ctx.getStreak?.() ?? 1);
  const addBonusXp = (xp) => { if (typeof ctx.addBonusXp === 'function') ctx.addBonusXp(xp); };

  let activeGameMeta = GAME_META[0];
  let timerSeconds = 0;
  let timerHandle = 0;
  let heritageLang = getLang();
  let heritageAwarded = new Set();

  /* ------------------------------------------------------------------ */
  /* 1. Code Playground — 11 Quest Cards + Difficulty Pills              */
  /* ------------------------------------------------------------------ */

  function refreshCardStars(gameId) {
    const card = document.querySelector(`#codeLab .game-directory-card[data-p3-game="${gameId}"]`);
    if (!card) return;
    const count = Math.max(0, Math.min(3, Number(readStarsMap()[gameId]) || 0));
    const slot = card.querySelector('.p3-quest-stars-slot');
    if (slot) slot.innerHTML = renderStarsHtml(count);
  }

  function awardGameStar(gameId, minStars = 1) {
    if (!gameId) return;
    const map = readStarsMap();
    const prev = Math.max(0, Math.min(3, Number(map[gameId]) || 0));
    const next = Math.min(3, Math.max(prev, minStars));
    if (next > prev) {
      map[gameId] = next;
      saveStarsMap(map);
      refreshCardStars(gameId);
      addBonusXp(5);
    }
  }

  function enhanceQuestCards() {
    const cards = [...document.querySelectorAll('#codeLab .game-directory-card')];
    if (!cards.length) return;
    const savedDiffs = readDifficultyMap();
    const savedStars = readStarsMap();

    cards.forEach((card, index) => {
      if (card.dataset.p3Enhanced === 'true') return;
      card.dataset.p3Enhanced = 'true';

      const meta = GAME_META[index] || GAME_META[0];
      card.setAttribute('data-p3-game', meta.id);
      card.setAttribute('data-p3-accent', meta.accent);

      // Replace raw emoji div with full-bleed v5 16:9 artwork + XP badge
      const gameArt = V5_GAMES[meta.id] || V5_ASSETS.coding;
      const oldEmoji = card.querySelector(':scope > div');
      const top = document.createElement('div');
      top.className = 'p3-quest-art';
      top.innerHTML = `
        <img src="${gameArt.sm}" srcset="${gameArt.srcset}" sizes="(max-width: 640px) 100vw, 320px" alt="${escapeHtml(meta.title)}" loading="lazy" decoding="async" draggable="false" />
        <span class="p3-quest-xp">${meta.xp}</span>`;
      if (oldEmoji) oldEmoji.replaceWith(top);
      else card.prepend(top);

      // Progress stars row (0–3 stars persisted per game)
      const starsSlot = document.createElement('div');
      starsSlot.className = 'p3-quest-stars-slot';
      starsSlot.innerHTML = renderStarsHtml(savedStars[meta.id] || 0);
      const heading = card.querySelector('h3');
      if (heading) heading.after(starsSlot);
      else card.append(starsSlot);

      // Interactive difficulty pills (Easy · Medium · Hard · Expert)
      const currentDiff = DIFFICULTIES.includes(savedDiffs[meta.id]) ? savedDiffs[meta.id] : 'Easy';
      const pills = document.createElement('div');
      pills.className = 'p3-diff-pills';
      pills.setAttribute('role', 'group');
      pills.setAttribute('aria-label', `${meta.title} difficulty`);
      pills.innerHTML = DIFFICULTIES.map((diff) => (
        `<button type="button" class="p3-diff-pill${diff === currentDiff ? ' is-active' : ''}" data-diff="${diff}" aria-pressed="${diff === currentDiff ? 'true' : 'false'}">${diff}</button>`
      )).join('');

      pills.addEventListener('click', (event) => {
        const btn = event.target instanceof Element ? event.target.closest('.p3-diff-pill') : null;
        if (!btn) return;
        const diff = btn.getAttribute('data-diff') || 'Easy';
        saveDifficulty(meta.id, diff);
        pills.querySelectorAll('.p3-diff-pill').forEach((p) => {
          const active = p === btn;
          p.classList.toggle('is-active', active);
          p.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      });

      const cta = card.querySelector(':scope > button');
      if (cta) {
        card.insertBefore(pills, cta);
        cta.textContent = `PLAY QUEST →`;
        cta.addEventListener('click', () => {
          activeGameMeta = meta;
          awardGameStar(meta.id, 1);
          updateArenaMeta();
        });
      } else {
        card.append(pills);
      }
    });

    // Hook "Run code" in First Programme to award a star cleanly
    if (typeof window.runIdilewaCode === 'function' && !window.runIdilewaCode.__p3Wrapped) {
      const origRun = window.runIdilewaCode;
      const wrapped = function (...args) {
        const res = origRun.apply(this, args);
        const cur = Number(readStarsMap().first) || 0;
        awardGameStar('first', Math.min(3, Math.max(2, cur + 1)));
        return res;
      };
      wrapped.__p3Wrapped = true;
      window.runIdilewaCode = wrapped;
    }

    // Wrap window.openCodeGame so Next game / external launchers keep Arena & stars in sync
    if (typeof window.openCodeGame === 'function' && !window.openCodeGame.__p3Wrapped) {
      const origOpenGame = window.openCodeGame;
      const wrappedOpen = function (id, ...rest) {
        const res = origOpenGame.apply(this, [id, ...rest]);
        const hit = GAME_META.find((g) => g.id === id);
        if (hit) {
          activeGameMeta = hit;
          awardGameStar(hit.id, 1);
          updateArenaMeta();
        }
        return res;
      };
      wrappedOpen.__p3Wrapped = true;
      window.openCodeGame = wrappedOpen;
    }

    // Listen for completion messages from embedded arcade game frames (works for srcdoc & hosted frames)
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || (data.type !== 'idilewa-game-complete' && data.type !== 'game-complete')) return;
      const fromFrame = [...document.querySelectorAll('iframe')].some((frame) => frame.contentWindow === event.source);
      if (!fromFrame && event.origin !== window.location.origin) return;
      const gid = data.gameId || activeGameMeta?.id;
      if (gid && GAME_META.some((g) => g.id === gid)) {
        const cur = Number(readStarsMap()[gid]) || 0;
        awardGameStar(gid, Math.min(3, cur + 1));
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 2. Unified Game Arena Shell (Stats + Bottom Sheet + Vocab Drawer)   */
  /* ------------------------------------------------------------------ */

  const backdrop = document.createElement('div');
  backdrop.className = 'p3-sheet-backdrop';
  backdrop.id = 'p3SheetBackdrop';
  document.body.append(backdrop);

  const howSheet = document.createElement('aside');
  howSheet.className = 'p3-bottom-sheet';
  howSheet.id = 'p3HowToSheet';
  howSheet.setAttribute('role', 'dialog');
  howSheet.setAttribute('aria-modal', 'true');
  howSheet.setAttribute('aria-label', 'How to play');
  document.body.append(howSheet);

  const vocabDrawer = document.createElement('aside');
  vocabDrawer.className = 'p3-vocab-drawer';
  vocabDrawer.id = 'p3VocabDrawer';
  vocabDrawer.setAttribute('role', 'dialog');
  vocabDrawer.setAttribute('aria-modal', 'true');
  vocabDrawer.setAttribute('aria-label', 'Game words vocabulary drawer');
  document.body.append(vocabDrawer);

  const arenaDock = document.createElement('div');
  arenaDock.className = 'p3-arena-dock';
  arenaDock.id = 'p3ArenaDock';
  arenaDock.innerHTML = `
    <button type="button" class="p3-arena-tool-btn" data-p3-open-sheet="how">📖 How to play</button>
    <button type="button" class="p3-arena-tool-btn" data-p3-open-sheet="vocab">🌍 Game Words</button>`;
  document.body.append(arenaDock);

  const codeLab = byId('codeLab');
  let arenaBar = null;
  if (codeLab && !byId('p3ArenaBar')) {
    arenaBar = document.createElement('div');
    arenaBar.className = 'p3-arena-bar';
    arenaBar.id = 'p3ArenaBar';
    arenaBar.innerHTML = `
      <div class="p3-arena-stats">
        <span class="p3-arena-stat p3-arena-stat--points" aria-label="Points">⭐ <span id="p3ArenaPoints">0</span></span>
        <span class="p3-arena-stat" aria-label="Timer">⏱ <span id="p3ArenaTimer">00:00</span></span>
        <span class="p3-arena-stat p3-arena-stat--streak" aria-label="Streak">🔥 <span id="p3ArenaStreak">1</span></span>
      </div>
      <div class="p3-arena-tools">
        <button type="button" class="p3-arena-tool-btn" data-p3-open-sheet="how">📖 How to play</button>
        <button type="button" class="p3-arena-tool-btn" data-p3-open-sheet="vocab">🌍 Game Words</button>
      </div>`;
    const navBar = byId('game-nav-bar');
    if (navBar) codeLab.insertBefore(arenaBar, navBar);
    else codeLab.prepend(arenaBar);
  }

  function closeDrawers() {
    backdrop.classList.remove('is-open');
    howSheet.classList.remove('is-open');
    vocabDrawer.classList.remove('is-open');
  }

  function openHowSheet() {
    closeDrawers();
    const diff = readDifficultyMap()[activeGameMeta.id] || 'Easy';
    howSheet.innerHTML = `
      <div class="p3-sheet-grabber" aria-hidden="true"></div>
      <div class="p3-sheet-head">
        <h3>${activeGameMeta.emoji} ${escapeHtml(activeGameMeta.title)} · ${escapeHtml(diff)}</h3>
        <button type="button" class="p2-close-btn" data-p3-close-sheet aria-label="Close instructions">×</button>
      </div>
      <ol class="p3-sheet-list">
        ${activeGameMeta.tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join('')}
      </ol>`;
    backdrop.classList.add('is-open');
    howSheet.classList.add('is-open');
  }

  function renderVocabDrawer(selectedLang = getLang()) {
    const words = GAME_WORDS[selectedLang] || GAME_WORDS['Yorùbá'];
    const labelLang = selectedLang === 'Swahili' ? 'Kiswahili' : selectedLang;
    vocabDrawer.innerHTML = `
      <div class="p3-sheet-head">
        <h3>🌍 Game Words · ${escapeHtml(labelLang)}</h3>
        <button type="button" class="p2-close-btn" data-p3-close-sheet aria-label="Close vocabulary drawer">×</button>
      </div>
      <div class="p3-diff-pills" role="group" aria-label="Vocabulary language">
        ${['Yorùbá', 'Igbo', 'Hausa', 'Swahili'].map((l) => (
          `<button type="button" class="p3-diff-pill${l === selectedLang ? ' is-active' : ''}" data-p3-vocab-lang="${l}">${l === 'Swahili' ? 'Kiswahili' : l}</button>`
        )).join('')}
      </div>
      <div class="p3-vocab-list">
        ${words.map(([en, nat]) => `
          <div class="p3-vocab-item">
            <div>
              <strong>${escapeHtml(nat)}</strong>
              <span>${escapeHtml(en)}</span>
            </div>
            <button type="button" class="p2-audio-chip" data-p3-vocab-speak="${escapeHtml(nat)}" data-p3-vocab-code="${escapeHtml(selectedLang)}" aria-label="Listen to ${escapeHtml(nat)}">🔊</button>
          </div>`).join('')}
      </div>`;
  }

  function openVocabDrawer() {
    closeDrawers();
    renderVocabDrawer(getLang());
    backdrop.classList.add('is-open');
    vocabDrawer.classList.add('is-open');
  }

  function updateArenaStats() {
    const pts = byId('p3ArenaPoints');
    const stk = byId('p3ArenaStreak');
    const tmr = byId('p3ArenaTimer');
    if (pts) pts.textContent = String(getPoints());
    if (stk) stk.textContent = String(getStreak());
    if (tmr) tmr.textContent = formatTimer(timerSeconds);
  }

  function updateArenaMeta() {
    const liveTitle = byId('game-current-title')?.textContent?.trim();
    if (liveTitle) {
      const hit = GAME_META.find((g) => g.title.toLowerCase() === liveTitle.toLowerCase());
      if (hit) activeGameMeta = hit;
    }
    updateArenaStats();
  }

  function syncArenaTimer() {
    const playing = Boolean(codeLab?.classList.contains('code-playing'));
    if (playing && !timerHandle) {
      timerSeconds = 0;
      updateArenaMeta();
      timerHandle = window.setInterval(() => {
        timerSeconds += 1;
        updateArenaStats();
      }, 1000);
    } else if (!playing && timerHandle) {
      window.clearInterval(timerHandle);
      timerHandle = 0;
      timerSeconds = 0;
      updateArenaStats();
      closeDrawers();
    }
  }

  if (codeLab) {
    new MutationObserver(syncArenaTimer).observe(codeLab, { attributes: true, attributeFilter: ['class'] });
  }

  /* ------------------------------------------------------------------ */
  /* 3. Ìjìròrò Offline Tutor — Duolingo Companion Banner                */
  /* ------------------------------------------------------------------ */

  function decorateTutorBubble(node) {
    if (!(node instanceof Element)) return;
    if (!node.classList.contains('chatBubble') || node.classList.contains('mine')) return;
    if (node.dataset.p3Avatar === 'true') return;
    node.dataset.p3Avatar = 'true';
    const row = document.createElement('div');
    row.className = 'p3-chat-row';
    const avatar = document.createElement('img');
    avatar.className = 'p3-chat-avatar';
    avatar.src = V5_ASSETS.conversation.sm;
    avatar.alt = 'Ìjìròrò mascot';
    avatar.decoding = 'async';
    node.before(row);
    row.append(avatar, node);
  }

  function enhanceTutorChat() {
    const panel = document.querySelector('#aiChat .labPanel');
    if (panel && !byId('p3TutorBanner')) {
      const banner = document.createElement('div');
      banner.id = 'p3TutorBanner';
      banner.className = 'p3-tutor-banner';
      banner.innerHTML = `
        ${createAnimatedMascotMarkup({ src: V5_ASSETS.conversation.sm, state: 'idle', size: 'md', layout: 'stack', label: 'Ìjìròrò Offline Tutor' })}
        <div class="p3-tutor-banner__copy">
          <h2 class="p3-tutor-banner__title">Ìjìròrò Offline Tutor</h2>
          <p class="p3-tutor-banner__sub">Tap any topic chip below for instant vowels, consonants, tones, proverbs, or code reasoning.</p>
        </div>`;
      panel.prepend(banner);
    }

    const log = byId('chatLog');
    if (log && log.dataset.p3AvatarWatch !== 'true') {
      log.dataset.p3AvatarWatch = 'true';
      [...log.querySelectorAll('.chatBubble:not(.mine)')].forEach(decorateTutorBubble);
      if (!log.children.length) {
        const welcome = document.createElement('div');
        welcome.className = 'chatBubble';
        welcome.textContent = 'Ẹ káàbọ̀! Tap Vowels, Consonants, Tones, Proverbs, Advanced, or Code reasoning below — or type your question.';
        log.append(welcome);
        decorateTutorBubble(welcome);
      }
      new MutationObserver((mutations) => {
        for (const m of mutations) {
          m.addedNodes.forEach((n) => {
            if (n instanceof Element && n.classList.contains('chatBubble') && !n.classList.contains('mine')) {
              decorateTutorBubble(n);
            }
          });
          if (m.removedNodes.length) {
            log.querySelectorAll('.p3-chat-row').forEach((row) => {
              if (!row.querySelector('.chatBubble')) row.remove();
            });
          }
        }
      }).observe(log, { childList: true, subtree: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 4. Heritage Stories — Tap-to-Reveal Literal vs Idiomatic + Check    */
  /* ------------------------------------------------------------------ */

  function mountHeritageDeck() {
    const section = byId('heritageLab');
    if (!section || byId('p3HeritageDeck')) return;
    const shell = document.createElement('div');
    shell.id = 'p3HeritageDeck';
    shell.className = 'p3-heritage-shell';
    shell.setAttribute('data-p1-root', 'true');
    section.append(shell);

    const renderDeck = () => {
      const card = HERITAGE_DECK[heritageLang] || HERITAGE_DECK['Yorùbá'];
      const display = heritageLang === 'Swahili' ? 'Kiswahili' : heritageLang;
      const fullText = card.lines.map((l) => l.native).join(' ');
      shell.innerHTML = `
        <div class="p3-diff-pills" role="group" aria-label="Story language">
          ${Object.keys(HERITAGE_DECK).map((l) => (
            `<button type="button" class="p3-diff-pill${l === heritageLang ? ' is-active' : ''}" data-p3-story-lang="${l}">${l === 'Swahili' ? 'Kiswahili' : l}</button>`
          )).join('')}
        </div>
        <article class="p3-story-card">
          <div class="p3-story-art">
            <img src="${(V5_HERITAGE_DECK[heritageLang] || V5_ASSETS.heritage).sm}" srcset="${(V5_HERITAGE_DECK[heritageLang] || V5_ASSETS.heritage).srcset}" sizes="(max-width: 768px) 100vw, 640px" alt="${escapeHtml(card.label)}" loading="lazy" decoding="async" />
          </div>
          <div class="p3-story-card__head">
            <span class="p3-story-kicker">${escapeHtml(display)} · ${escapeHtml(card.title)}</span>
            <button type="button" class="p2-audio-chip" data-p3-story-speak="${escapeHtml(fullText)}">🔊 Listen all</button>
          </div>
          <p class="p3-record-status">Tap any sentence below to toggle between its word-for-word literal meaning and idiomatic takeaway.</p>
          <div class="p3-story-sentences">
            ${card.lines.map((line, i) => `
              <div class="p3-sentence-card" data-p3-line="${i}">
                <div class="p3-sentence-head">
                  <span class="p3-sentence-num">${i + 1}</span>
                  <strong class="p3-story-native">${escapeHtml(line.native)}</strong>
                  <button type="button" class="p2-audio-chip" data-p3-story-speak="${escapeHtml(line.native)}" aria-label="Listen to sentence ${i + 1}">🔊</button>
                </div>
                <div class="p3-reveal-grid">
                  <button type="button" class="p3-reveal-tile" data-p3-reveal="literal" data-p3-line-idx="${i}" aria-expanded="false">
                    <span class="p3-reveal-tile__label">Literal Meaning</span>
                    <span class="p3-reveal-tile__body">Tap to reveal word-for-word</span>
                  </button>
                  <button type="button" class="p3-reveal-tile p3-reveal-tile--idiom" data-p3-reveal="idiomatic" data-p3-line-idx="${i}" aria-expanded="false">
                    <span class="p3-reveal-tile__label">Idiomatic Meaning</span>
                    <span class="p3-reveal-tile__body">Tap to reveal cultural meaning</span>
                  </button>
                </div>
              </div>`).join('')}
          </div>
          <p class="p3-record-status">${escapeHtml(card.note)}</p>
          <div class="p3-heritage-quiz">
            <strong>Comprehension check: ${escapeHtml(card.question)}</strong>
            <div class="p3-heritage-choices">
              ${card.options.map((opt, idx) => (
                `<button type="button" class="p3-heritage-choice" data-p3-story-ans="${idx}">${escapeHtml(opt)}</button>`
              )).join('')}
            </div>
            <div class="p3-heritage-feedback" id="p3HeritageFeedback" aria-live="polite"></div>
          </div>
        </article>`;
    };

    shell.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const langBtn = target.closest('[data-p3-story-lang]');
      if (langBtn) {
        heritageLang = langBtn.getAttribute('data-p3-story-lang') || 'Yorùbá';
        renderDeck();
        return;
      }

      const speakBtn = target.closest('[data-p3-story-speak]');
      if (speakBtn) {
        speakWord(speakBtn.getAttribute('data-p3-story-speak') || '', heritageLang);
        return;
      }

      const revealBtn = target.closest('[data-p3-reveal]');
      if (revealBtn) {
        const card = HERITAGE_DECK[heritageLang] || HERITAGE_DECK['Yorùbá'];
        const lineIdx = Number(revealBtn.getAttribute('data-p3-line-idx') || 0);
        const line = card.lines[lineIdx] || card.lines[0];
        const kind = revealBtn.getAttribute('data-p3-reveal');
        const body = revealBtn.querySelector('.p3-reveal-tile__body');
        const revealed = revealBtn.classList.toggle('is-revealed');
        revealBtn.setAttribute('aria-expanded', revealed ? 'true' : 'false');
        if (body && line) {
          body.textContent = revealed
            ? (kind === 'literal' ? line.literal : line.idiomatic)
            : (kind === 'literal' ? 'Tap to reveal word-for-word' : 'Tap to reveal cultural meaning');
        }
        return;
      }

      const ansBtn = target.closest('[data-p3-story-ans]');
      if (ansBtn) {
        const card = HERITAGE_DECK[heritageLang] || HERITAGE_DECK['Yorùbá'];
        const idx = Number(ansBtn.getAttribute('data-p3-story-ans'));
        const ok = idx === card.answerIndex;
        shell.querySelectorAll('.p3-heritage-choice').forEach((b) => b.classList.remove('is-good', 'is-bad'));
        ansBtn.classList.add(ok ? 'is-good' : 'is-bad');
        const fb = byId('p3HeritageFeedback');
        if (fb) {
          fb.classList.toggle('is-wrong', !ok);
          if (ok) {
            const first = !heritageAwarded.has(heritageLang);
            if (first) {
              heritageAwarded.add(heritageLang);
              addBonusXp(5);
            }
            fb.textContent = first ? '✓ Correct! +5 XP — great cultural insight.' : '✓ Correct! Well remembered.';
          } else {
            fb.textContent = 'Not quite — tap any Idiomatic Meaning tile above for a clue.';
          }
        }
      }
    });

    renderDeck();
  }

  /* ------------------------------------------------------------------ */
  /* 5. Touch-Swipeable Learner Stories Carousel                         */
  /* ------------------------------------------------------------------ */

  function enhanceLearnerCarousel() {
    const win = document.querySelector('#testimonials .testWindow');
    if (!win || win.dataset.p3Swipe === 'ready') return;
    win.dataset.p3Swipe = 'ready';

    let startX = 0;
    let dragging = false;

    win.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      dragging = true;
    }, { passive: true });

    win.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      const dx = e.clientX - startX;
      if (Math.abs(dx) >= 40 && typeof window.moveTest === 'function') {
        window.moveTest(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    win.addEventListener('pointercancel', () => {
      dragging = false;
    }, { passive: true });

    const section = byId('testimonials');
    if (section && !section.querySelector('.p3-swipe-hint')) {
      const hint = document.createElement('p');
      hint.className = 'p3-swipe-hint';
      hint.textContent = 'Swipe left or right to read all 4 learner stories (Tọ́yìn · Túndé · Zainab · Amina)';
      section.querySelector('.testShell')?.after(hint);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Global Event Wiring                                                 */
  /* ------------------------------------------------------------------ */

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const openBtn = target.closest('[data-p3-open-sheet]');
    if (openBtn) {
      const which = openBtn.getAttribute('data-p3-open-sheet');
      if (which === 'how') openHowSheet();
      else if (which === 'vocab') openVocabDrawer();
      return;
    }

    if (target === backdrop || target.closest('[data-p3-close-sheet]')) {
      closeDrawers();
      return;
    }

    const vLang = target.closest('[data-p3-vocab-lang]');
    if (vLang) {
      renderVocabDrawer(vLang.getAttribute('data-p3-vocab-lang') || 'Yorùbá');
      return;
    }

    const vSpeak = target.closest('[data-p3-vocab-speak]');
    if (vSpeak) {
      speakWord(
        vSpeak.getAttribute('data-p3-vocab-speak') || '',
        vSpeak.getAttribute('data-p3-vocab-code') || getLang(),
      );
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeDrawers();
    }
  });

  /* ------------------------------------------------------------------ */
  /* 6. Replace inline base64 / legacy photos with v5 3D WebP portraits  */
  /* ------------------------------------------------------------------ */

  function upgradeLegacyPortraits() {
    document.querySelectorAll('#tutors .tutorCard img').forEach((img, index) => {
      const art = V5_TUTORS[index % V5_TUTORS.length];
      if (!art) return;
      img.src = art.sm;
      img.srcset = art.srcset;
      img.sizes = '(max-width: 640px) 100vw, 280px';
      img.loading = 'lazy';
      img.decoding = 'async';
    });

    document.querySelectorAll('#testimonials .testSlide img').forEach((img, index) => {
      const art = V5_LEARNER_STORIES[index % V5_LEARNER_STORIES.length];
      if (!art) return;
      img.src = art.sm;
      img.srcset = art.srcset;
      img.sizes = '(max-width: 640px) 100vw, 320px';
      img.loading = 'lazy';
      img.decoding = 'async';
    });

    const homeFeatureMap = {
      voice: V5_ASSETS.vocabulary,
      code: V5_ASSETS.coding,
      ai: V5_ASSETS.conversation,
      heritage: V5_ASSETS.heritage,
    };
    document.querySelectorAll('#home .featureTile').forEach((tile) => {
      const key = Object.keys(homeFeatureMap).find((k) => tile.classList.contains(k));
      const img = tile.querySelector('img');
      if (!key || !img) return;
      img.src = homeFeatureMap[key].sm;
      img.srcset = homeFeatureMap[key].srcset;
      img.sizes = '260px';
      img.loading = 'lazy';
      img.decoding = 'async';
    });
  }

  /* ------------------------------------------------------------------ */
  /* 7. Live Tutorship — Slide-Up Chat Preview Drawer Enhancements       */
  /* ------------------------------------------------------------------ */

  function enhanceTutorPreviewDrawer() {
    const modal = byId('tutorModal');
    const dialogTop = modal?.querySelector('.tutorDialogTop');
    const log = byId('tutorChatLog');
    const form = byId('tutorChatForm');
    if (!modal || !dialogTop || !log || !form || modal.dataset.p3Enhanced === 'true') return;
    modal.dataset.p3Enhanced = 'true';

    let activeTutorName = 'Adé';

    // Grabber bar for slide-up sheet feel
    const grabber = document.createElement('div');
    grabber.className = 'p3-sheet-grabber';
    grabber.setAttribute('aria-hidden', 'true');
    dialogTop.before(grabber);

    // Quick starter chips above compose form
    const starterBar = document.createElement('div');
    starterBar.className = 'p3-tutor-starters';
    starterBar.setAttribute('role', 'group');
    starterBar.setAttribute('aria-label', 'Preview conversation starters');
    form.before(starterBar);

    const portrait = document.createElement('img');
    portrait.className = 'p3-tutor-modal-avatar';
    portrait.alt = 'Selected tutor portrait';
    dialogTop.prepend(portrait);

    const listenBtn = document.createElement('button');
    listenBtn.type = 'button';
    listenBtn.className = 'p2-audio-chip';
    listenBtn.textContent = '🔊 Listen';
    dialogTop.querySelector('.tutorClose')?.before(listenBtn);

    function appendTutorReply(text) {
      const bubble = document.createElement('div');
      bubble.className = 'tutorBubble';
      bubble.textContent = text;
      log.append(bubble);
      log.scrollTop = log.scrollHeight;
    }

    function applyTutorProfile(name) {
      activeTutorName = TUTOR_PROFILES[name] ? name : 'Adé';
      const profile = TUTOR_PROFILES[activeTutorName];
      const art = V5_TUTORS[profile.artIndex % V5_TUTORS.length];
      if (art) portrait.src = art.sm;
      portrait.alt = `${activeTutorName} portrait`;
      log.innerHTML = '';
      appendTutorReply(profile.greeting);
      starterBar.innerHTML = profile.samplePrompts.map((p, idx) => (
        `<button type="button" class="p3-diff-pill" data-p3-tutor-prompt="${idx}">${escapeHtml(p.label)}</button>`
      )).join('');
    }

    listenBtn.addEventListener('click', () => {
      const profile = TUTOR_PROFILES[activeTutorName] || TUTOR_PROFILES['Adé'];
      speakWord(profile.greeting, normalizeLang(profile.lang));
    });

    starterBar.addEventListener('click', (event) => {
      const btn = event.target instanceof Element ? event.target.closest('[data-p3-tutor-prompt]') : null;
      if (!btn) return;
      const profile = TUTOR_PROFILES[activeTutorName] || TUTOR_PROFILES['Adé'];
      const item = profile.samplePrompts[Number(btn.getAttribute('data-p3-tutor-prompt'))];
      if (!item) return;
      const mine = document.createElement('div');
      mine.className = 'tutorBubble mine';
      mine.textContent = item.label;
      log.append(mine);
      appendTutorReply(item.reply);
    });

    form.addEventListener('submit', () => {
      window.setTimeout(() => {
        appendTutorReply(`Preview reply from ${activeTutorName}: Great question! Try one of the starter chips above or practise this inside the Language Academy.`);
      }, 220);
    });

    if (typeof window.openTutorChat === 'function' && !window.openTutorChat.__p3Wrapped) {
      const origOpen = window.openTutorChat;
      const wrapped = function (name, lang) {
        const res = origOpen.apply(this, arguments);
        applyTutorProfile(name || 'Adé');
        if (lang && !TUTOR_PROFILES[name]) {
          const desc = byId('tutorDialogDesc');
          if (desc) desc.textContent = lang;
        }
        return res;
      };
      wrapped.__p3Wrapped = true;
      window.openTutorChat = wrapped;
    }
  }

  // Boot all Phase 3 & 4 enhancements
  enhanceQuestCards();
  enhanceTutorChat();
  mountHeritageDeck();
  enhanceLearnerCarousel();
  upgradeLegacyPortraits();
  enhanceTutorPreviewDrawer();
  updateArenaStats();
  syncArenaTimer();

  return {
    refreshArena: updateArenaMeta,
    closeDrawers,
  };
}
