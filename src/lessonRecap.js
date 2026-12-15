const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const LANG_NAMES = { 'Yorùbá': 'Yorùbá', Igbo: 'Igbo', Hausa: 'Hausa', Swahili: 'Kiswahili' };

const CONFETTI_COLORS = ['#1b4332', '#2b7a55', '#b08968', '#e0a458', '#e06a4a', '#7cc4e8', '#f2c94c', '#c98b6b'];

function injectStyles() {
  if (document.getElementById('id-recap-style')) return;
  const style = document.createElement('style');
  style.id = 'id-recap-style';
  style.textContent = `
    .id-recap {
      position: fixed;
      inset: 0;
      z-index: 9600;
      display: grid;
      place-items: center;
      padding: 14px;
      background: rgba(15, 23, 42, 0.46);
      opacity: 0;
      visibility: hidden;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 260ms;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      -webkit-tap-highlight-color: transparent;
    }
    .id-recap.is-open {
      opacity: 1;
      visibility: visible;
      transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-recap__card {
      position: relative;
      width: min(410px, 100%);
      max-height: 94dvh;
      overflow-y: auto;
      border-radius: 28px;
      background: #FFFDFB;
      color: #0F172A;
      box-shadow: 0 24px 70px rgba(15, 23, 42, 0.3);
      transform: translateY(26px) scale(0.95);
      opacity: 0;
      transition: transform 460ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms cubic-bezier(0.22, 1, 0.36, 1);
      overflow-x: hidden;
    }
    .id-recap.is-open .id-recap__card { transform: translateY(0) scale(1); opacity: 1; }

    .id-recap__scene {
      position: relative;
      height: 198px;
      overflow: hidden;
      background: linear-gradient(180deg, #FDEDE6 0%, #FBF3EC 55%, #FFFDFB 100%);
    }
    .id-recap__shelf {
      position: absolute;
      bottom: 0;
      width: 74px;
      border-radius: 10px 10px 0 0;
      background: rgba(214, 166, 138, 0.22);
    }
    .id-recap__shelf--left { left: 10px; height: 128px; }
    .id-recap__shelf--right { right: 8px; height: 146px; }
    .id-recap__shelf::before,
    .id-recap__shelf::after {
      content: '';
      position: absolute;
      left: 10px;
      right: 10px;
      height: 12px;
      border-radius: 4px;
      background: rgba(176, 137, 104, 0.26);
    }
    .id-recap__shelf::before { top: 26px; }
    .id-recap__shelf::after { top: 64px; }
    .id-recap__bookset {
      position: absolute;
      top: 10px;
      left: 14px;
      display: flex;
      gap: 4px;
      align-items: flex-end;
    }
    .id-recap__bookset i { display: block; width: 6px; border-radius: 2px; background: rgba(176, 137, 104, 0.34); }
    .id-recap__bookset i:nth-child(1) { height: 22px; }
    .id-recap__bookset i:nth-child(2) { height: 30px; background: rgba(224, 106, 74, 0.34); }
    .id-recap__bookset i:nth-child(3) { height: 26px; }
    .id-recap__bookset i:nth-child(4) { height: 34px; background: rgba(27, 67, 50, 0.28); }

    .id-recap__confetti {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 1;
    }
    .id-recap__piece {
      position: absolute;
      left: 50%;
      top: 150px;
      width: var(--w, 8px);
      height: var(--h, 12px);
      border-radius: var(--r, 2px);
      background: var(--c, #1b4332);
      opacity: 0;
      will-change: transform, opacity;
    }
    .id-recap.is-open .id-recap__piece {
      animation: idRecapShoot var(--dur, 1.5s) cubic-bezier(0.16, 0.7, 0.4, 1) var(--delay, 0s) forwards;
    }
    @keyframes idRecapShoot {
      0% { opacity: 0; transform: translate(-50%, 0) scale(0.4) rotate(0deg); }
      12% { opacity: 1; }
      34% { opacity: 1; transform: translate(calc(-50% + var(--dx) * 0.55), calc(var(--rise) * 1px)) scale(1) rotate(calc(var(--spin) * 0.45 * 1deg)); }
      100% { opacity: 0; transform: translate(calc(-50% + var(--dx) * 1.35), calc(var(--fall) * 1px)) scale(0.85) rotate(calc(var(--spin) * 1deg)); }
    }

    .id-recap__mascot {
      position: absolute;
      left: 50%;
      bottom: 6px;
      width: 126px;
      height: 158px;
      margin-left: -63px;
      z-index: 2;
      transform-origin: 50% 100%;
    }
    .id-recap.is-open .id-recap__mascot {
      animation: idRecapMascot 900ms cubic-bezier(0.22, 1, 0.36, 1) both, idRecapBob 3s ease-in-out 900ms infinite;
    }
    @keyframes idRecapMascot {
      0% { opacity: 0; transform: translateY(18px) scale(0.72) rotate(-3deg); }
      60% { opacity: 1; transform: translateY(-4px) scale(1.04) rotate(2deg); }
      100% { opacity: 1; transform: translateY(0) scale(1) rotate(0deg); }
    }
    @keyframes idRecapBob {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-4px); }
    }
    .id-recap__mascot svg { width: 100%; height: 100%; display: block; overflow: visible; }
    .id-recap__shadow {
      position: absolute;
      left: 50%;
      bottom: 4px;
      width: 92px;
      height: 14px;
      margin-left: -46px;
      border-radius: 50%;
      background: rgba(120, 82, 60, 0.16);
      filter: blur(2px);
      z-index: 1;
    }

    .id-recap__body { padding: 4px 18px 18px; }
    .id-recap__title {
      margin: 2px 0 6px;
      text-align: center;
      font-size: 22px;
      line-height: 1.24;
      letter-spacing: -0.02em;
      font-weight: 800;
      color: #0F172A;
    }
    .id-recap.is-open .id-recap__title {
      animation: idRecapRise 520ms cubic-bezier(0.22, 1, 0.36, 1) 160ms both;
    }
    @keyframes idRecapRise {
      0% { opacity: 0; transform: translateY(10px); }
      100% { opacity: 1; transform: translateY(0); }
    }

    .id-recap__words {
      margin: 10px 0 10px;
      padding: 12px 12px 13px;
      border-radius: 18px;
      background: #FDF0F2;
      border: 1px solid rgba(224, 106, 74, 0.12);
    }
    .id-recap__words-label {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin-bottom: 9px;
      color: #c0503a;
      font-size: 10.5px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .id-recap__words-label svg { width: 13px; height: 13px; }
    .id-recap__chips {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 7px;
    }
    .id-recap__chip {
      padding: 7px 13px;
      border-radius: 12px;
      background: #FFFFFF;
      color: #b84a36;
      font-size: 13.5px;
      font-weight: 800;
      line-height: 1.15;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
      opacity: 0;
      transform: translateY(8px) scale(0.8);
    }
    .id-recap__chip small {
      display: block;
      margin-top: 2px;
      color: #7c6a62;
      font-size: 10.5px;
      font-weight: 600;
    }
    .id-recap.is-open .id-recap__chip {
      animation: idRecapChip 460ms cubic-bezier(0.22, 1, 0.36, 1) calc(260ms + var(--i, 0) * 70ms) both;
    }
    @keyframes idRecapChip {
      0% { opacity: 0; transform: translateY(8px) scale(0.8); }
      65% { opacity: 1; transform: translateY(-2px) scale(1.06); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }

    .id-recap__stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 10px;
    }
    .id-recap__stat {
      padding: 10px 8px 11px;
      border-radius: 16px;
      text-align: center;
      opacity: 0;
      transform: translateY(10px);
    }
    .id-recap.is-open .id-recap__stat {
      animation: idRecapRise 460ms cubic-bezier(0.22, 1, 0.36, 1) calc(420ms + var(--i, 0) * 80ms) both;
    }
    .id-recap__stat--time { background: #E8F4FB; color: #1c6fa5; }
    .id-recap__stat--accuracy { background: #FEF4D6; color: #8a5a00; }
    .id-recap__stat--words { background: #E7F5EC; color: #1b4332; }
    .id-recap__stat small {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      opacity: 0.9;
    }
    .id-recap__stat small svg { width: 11px; height: 11px; }
    .id-recap__stat strong {
      display: block;
      margin-top: 3px;
      font-size: 22px;
      line-height: 1.1;
      font-weight: 800;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }

    .id-recap__banner {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 12px;
      padding: 10px 12px;
      border-radius: 14px;
      background: #F3F4F6;
      color: #334155;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.35;
      opacity: 0;
      transform: translateY(10px);
    }
    .id-recap__banner strong { color: #c0503a; }
    .id-recap.is-open .id-recap__banner {
      animation: idRecapRise 460ms cubic-bezier(0.22, 1, 0.36, 1) 680ms both;
    }
    .id-recap__banner svg { width: 16px; height: 16px; flex: 0 0 auto; color: #b08968; }
    .id-recap__dots { display: inline-flex; gap: 3px; margin-left: auto; }
    .id-recap__dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(15, 23, 42, 0.16); }
    .id-recap__dots i.is-done { background: #1b4332; }

    .id-recap__actions {
      display: flex;
      align-items: center;
      gap: 10px;
      opacity: 0;
      transform: translateY(10px);
    }
    .id-recap.is-open .id-recap__actions {
      animation: idRecapRise 460ms cubic-bezier(0.22, 1, 0.36, 1) 760ms both;
    }
    .id-recap__close {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      flex: 0 0 auto;
      border: 1px solid rgba(15, 23, 42, 0.1);
      border-radius: 14px;
      background: #FFFFFF;
      color: #0F172A;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-recap__close:hover { background: #F3F4F6; }
    .id-recap__close:active { transform: scale(0.98); }
    .id-recap__close:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }
    .id-recap__close svg { width: 19px; height: 19px; }
    .id-recap__next {
      flex: 1;
      min-height: 48px;
      border: 0;
      border-radius: 14px;
      background: #1b4332;
      color: #FFFFFF;
      font: inherit;
      font-size: 15px;
      font-weight: 800;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), transform 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    .id-recap__next:hover { background: #143528; }
    .id-recap__next:active { transform: scale(0.98); }
    .id-recap__next:focus-visible { outline: 3px solid #b08968; outline-offset: 2px; }

    @media (prefers-reduced-motion: reduce) {
      .id-recap,
      .id-recap__card,
      .id-recap__mascot,
      .id-recap__title,
      .id-recap__chip,
      .id-recap__stat,
      .id-recap__banner,
      .id-recap__actions,
      .id-recap__close,
      .id-recap__next { transition: none !important; animation: none !important; }
      .id-recap__title,
      .id-recap__chip,
      .id-recap__stat,
      .id-recap__banner,
      .id-recap__actions,
      .id-recap__mascot { opacity: 1 !important; transform: none !important; }
      .id-recap__piece { display: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function mascotSvg() {
  return `<svg viewBox="0 0 140 170" aria-hidden="true" focusable="false">
    <ellipse cx="70" cy="158" rx="46" ry="9" fill="rgba(120,82,60,0.14)"/>
    <path d="M40 158c0-30 8-50 30-56 22 6 30 26 30 56Z" fill="#1b4332"/>
    <path d="M52 120c6 8 12 12 18 12s12-4 18-12c-2 14-4 26-4 38H56c0-12-2-24-4-38Z" fill="#2b7a55" opacity="0.55"/>
    <circle cx="70" cy="70" r="32" fill="#8a5a3c"/>
    <path d="M38 66c-2-14 6-30 24-34 6-8 18-8 24 0 16 4 24 18 22 34-6-6-10-10-16-12-8 4-20 5-30 1-8 3-18 5-24 11Z" fill="#241812"/>
    <circle cx="36" cy="64" r="9" fill="#241812"/>
    <circle cx="104" cy="64" r="9" fill="#241812"/>
    <circle cx="39" cy="80" r="4" fill="#f2c94c"/>
    <circle cx="101" cy="80" r="4" fill="#f2c94c"/>
    <path d="M55 72c3-3 8-3 11 0M74 72c3-3 8-3 11 0" stroke="#241812" stroke-width="3" fill="none" stroke-linecap="round"/>
    <ellipse cx="72" cy="86" rx="9" ry="7" fill="#6f452c"/>
    <path d="M63 88c3 5 7 7 9 7s6-2 9-7" stroke="#2e1a10" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M30 118c8-12 22-18 40-18s32 6 40 18l-8 14c-8-9-19-14-32-14s-24 5-32 14Z" fill="#b08968"/>
    <path d="M30 118c10-12 24-18 40-18v20c-13 0-24 5-32 14Z" fill="#e8d5bd"/>
    <path d="M110 118c-10-12-24-18-40-18v20c13 0 24 5 32 14Z" fill="#f5e8d6"/>
    <path d="M30 118l-12 18c14 12 34 18 52 18s38-6 52-18l-12-18c-10 10-24 16-40 16s-30-6-40-16Z" fill="#1b4332"/>
    <path d="M18 136c14 11 33 18 52 18s38-7 52-18" stroke="#d9e8df" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M46 128l-4 20M94 128l4 20" stroke="#0f172a" stroke-width="1.6" opacity="0.25" stroke-linecap="round"/>
    <path d="M24 112c8-4 16-2 18 6" stroke="#8a5a3c" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M116 112c-8-4-16-2-18 6" stroke="#8a5a3c" stroke-width="7" fill="none" stroke-linecap="round"/>
    <circle cx="42" cy="116" r="6" fill="#8a5a3c"/>
    <circle cx="98" cy="116" r="6" fill="#8a5a3c"/>
  </svg>`;
}

function iconBook() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5"/></svg>`;
}

function iconClock() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
}

function iconTarget() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>`;
}

function iconLeaf() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14 1 9-4 15-12 15"/><path d="M5 19c3-5 7-8 11-10"/></svg>`;
}

function iconSpark() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z"/></svg>`;
}

function formatTime(totalSeconds) {
  const s = Math.max(0, totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function readProgressCount(langName, level, age) {
  try {
    const all = JSON.parse(localStorage.getItem('idilewa-progress') || '{}');
    const key = [langName, level, age].join('|');
    const list = all[key];
    return Array.isArray(list) ? list.length : 0;
  } catch (_) {
    return 0;
  }
}

function readLessonInfo() {
  const info = {
    langName: 'Yorùbá',
    level: 'Elementary',
    age: '6–8',
    stage: 0,
    word: '',
    meaning: '',
    stageCount: 20,
  };
  try {
    if (typeof lang === 'string' && lang) info.langName = LANG_NAMES[lang] || lang;
    if (typeof level === 'string' && level) info.level = level;
    if (typeof age === 'string' && age) info.age = age;
    if (typeof stage === 'number') info.stage = stage;
    if (typeof data !== 'undefined' && data && data[info.langName] && data[info.langName][info.stage]) {
      const item = data[info.langName][info.stage];
      if (Array.isArray(item)) {
        info.word = String(item[0] || '');
        info.meaning = String(item[1] || '');
      }
    }
  } catch (_) {
    // Legacy lesson scope was not available. Fall back to the page text below.
  }
  if (!info.word) {
    const title = document.querySelector('#learning #word, #learning .lessonWord, #learning .wordCard strong');
    if (title) info.word = (title.textContent || '').trim();
  }
  return info;
}

function buildPieces(count) {
  let html = '';
  for (let i = 0; i < count; i += 1) {
    const angle = -150 + Math.random() * 100; // mostly upward, left and right
    const power = 1 + Math.random();
    const dx = Math.round(Math.cos((angle * Math.PI) / 180) * 150 * power);
    const rise = -Math.round(50 + Math.random() * 120);
    const fall = 150 + Math.round(Math.random() * 80);
    const w = 5 + Math.round(Math.random() * 4);
    const h = 7 + Math.round(Math.random() * 7);
    const round = Math.random() > 0.6;
    const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    const spin = (Math.random() > 0.5 ? 1 : -1) * (220 + Math.round(Math.random() * 420));
    const dur = (1.15 + Math.random() * 0.7).toFixed(2);
    const delay = (Math.random() * 0.16).toFixed(2);
    html += `<i class="id-recap__piece" style="--dx:${dx}px;--rise:${rise};--fall:${fall}px;--w:${w}px;--h:${h}px;--r:${round ? '50%' : '2px'};--c:${color};--spin:${spin};--dur:${dur}s;--delay:${delay}s"></i>`;
  }
  return html;
}

let layer = null;
let bypass = false;
let stageStartedAt = Date.now();
let lastStageSignature = '';
let activeTrigger = null;
let activeInfo = null;
let activeElapsed = 0;
let tickFrame = 0;

function trackStage() {
  const quiz = document.getElementById('quiz');
  const title = document.getElementById('lessonTitle');
  if (!quiz) return;
  const signature = `${title ? title.textContent : ''}|${quiz.textContent || ''}`;
  if (signature && signature !== lastStageSignature) {
    lastStageSignature = signature;
    stageStartedAt = Date.now();
  }
}

function buildOverlay() {
  const overlay = document.createElement('div');
  overlay.className = 'id-recap';
  overlay.id = 'idRecap';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `
    <section class="id-recap__card" role="dialog" aria-modal="true" aria-labelledby="idRecapTitle" tabindex="-1">
      <div class="id-recap__scene" aria-hidden="true">
        <div class="id-recap__shelf id-recap__shelf--left"><span class="id-recap__bookset"><i></i><i></i><i></i><i></i></span></div>
        <div class="id-recap__shelf id-recap__shelf--right"><span class="id-recap__bookset"><i></i><i></i><i></i><i></i></span></div>
        <div class="id-recap__confetti" id="idRecapConfetti"></div>
        <span class="id-recap__shadow"></span>
        <div class="id-recap__mascot">${mascotSvg()}</div>
      </div>
      <div class="id-recap__body">
        <h2 class="id-recap__title" id="idRecapTitle">Our vocabulary is 1 word stronger now</h2>
        <div class="id-recap__words">
          <span class="id-recap__words-label">${iconBook()} Words learned</span>
          <div class="id-recap__chips" id="idRecapChips"></div>
        </div>
        <div class="id-recap__stats">
          <div class="id-recap__stat id-recap__stat--time" style="--i:0">
            <small>${iconClock()} Time</small>
            <strong id="idRecapTime">0:00</strong>
          </div>
          <div class="id-recap__stat id-recap__stat--accuracy" style="--i:1">
            <small>${iconTarget()} Accuracy</small>
            <strong id="idRecapAccuracy">0%</strong>
          </div>
          <div class="id-recap__stat id-recap__stat--words" style="--i:2">
            <small>${iconLeaf()} Words</small>
            <strong id="idRecapWords">0</strong>
          </div>
        </div>
        <div class="id-recap__banner">
          ${iconSpark()}
          <span id="idRecapBanner">Keep going! <strong>4 stages</strong> till reward!</span>
          <span class="id-recap__dots" id="idRecapDots" aria-hidden="true"></span>
        </div>
        <div class="id-recap__actions">
          <button class="id-recap__close" type="button" aria-label="Close recap" data-recap-close>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
          <button class="id-recap__next" type="button" data-recap-next>Next stage</button>
        </div>
      </div>
    </section>
  `;
  return overlay;
}

function animateNumber(el, target, duration, formatter) {
  const fmt = formatter || ((v) => String(v));
  if (reducedMotion || duration <= 0) {
    el.textContent = fmt(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(Math.round(target * eased));
    if (t < 1) tickFrame = window.requestAnimationFrame(step);
  };
  tickFrame = window.requestAnimationFrame(step);
}

function openRecap(trigger, info) {
  injectStyles();
  if (!layer) {
    layer = buildOverlay();
    document.body.appendChild(layer);
    layer.querySelector('[data-recap-close]').addEventListener('click', finishRecap);
    layer.querySelector('[data-recap-next]').addEventListener('click', finishRecap);
    layer.addEventListener('click', (event) => {
      if (event.target === layer) finishRecap();
    });
    document.addEventListener('keydown', (event) => {
      if (!layer.classList.contains('is-open')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        finishRecap();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = [...layer.querySelectorAll('button')];
        const index = focusable.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) {
          event.preventDefault();
          focusable[focusable.length - 1].focus();
        } else if (!event.shiftKey && index === focusable.length - 1) {
          event.preventDefault();
          focusable[0].focus();
        }
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || !layer.classList.contains('is-open')) return;
      layer.classList.remove('is-open');
      layer.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      if (tickFrame) window.cancelAnimationFrame(tickFrame);
    });
  }

  activeTrigger = trigger;
  activeInfo = info;

  const pieces = layer.querySelector('#idRecapConfetti');
  pieces.innerHTML = buildPieces(40);

  const title = layer.querySelector('#idRecapTitle');
  const chips = layer.querySelector('#idRecapChips');
  const chipItems = [];
  if (info.word) chipItems.push({ label: info.word, meaning: info.meaning });
  else chipItems.push({ label: 'New word', meaning: info.langName });
  chips.innerHTML = chipItems
    .map((chip, i) => `<span class="id-recap__chip" style="--i:${i}">${chip.label}${chip.meaning ? `<small>${chip.meaning}</small>` : ''}</span>`)
    .join('');

  const wordCount = Math.max(1, chipItems.length);
  title.textContent = `Our vocabulary is ${wordCount} ${wordCount === 1 ? 'word' : 'words'} stronger now`;
  layer.querySelector('#idRecapWords').textContent = String(wordCount);

  const completedStages = Math.max(
    readProgressCount(info.langName, info.level, info.age),
    info.stage + 1,
  );
  const isFinal = info.stage >= info.stageCount - 1;
  const banner = layer.querySelector('#idRecapBanner');
  const nextBtn = layer.querySelector('[data-recap-next]');
  if (isFinal) {
    banner.innerHTML = 'Pathway complete! <strong>20 stages</strong> of ' + info.langName + ' done!';
    nextBtn.textContent = 'See my progress';
  } else {
    const catchUp = ((Math.floor((completedStages - 1) / 5) + 1) * 5) - completedStages;
    const till = Math.max(1, catchUp === 0 ? 5 : catchUp);
    banner.innerHTML = `Keep going! <strong>${till} ${till === 1 ? 'stage' : 'stages'}</strong> till reward!`;
    nextBtn.textContent = 'Next stage';
  }
  const dots = layer.querySelector('#idRecapDots');
  dots.innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < (completedStages % 5 === 0 ? 5 : completedStages % 5) ? 'is-done' : ''}"></i>`).join('');

  // A correct answer was already chosen, so accuracy for this stage is 100%.
  const elapsed = Math.max(0, Math.round((Date.now() - stageStartedAt) / 1000));
  activeElapsed = elapsed;

  if (tickFrame) window.cancelAnimationFrame(tickFrame);
  layer.classList.add('is-open');
  layer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';

  const timeEl = layer.querySelector('#idRecapTime');
  const accEl = layer.querySelector('#idRecapAccuracy');
  const wordsEl = layer.querySelector('#idRecapWords');
  animateNumber(timeEl, elapsed, 800, formatTime);
  animateNumber(accEl, 100, 800, (v) => `${v}%`);
  animateNumber(wordsEl, wordCount, 700);

  window.setTimeout(() => {
    if (layer.classList.contains('is-open')) nextBtn.focus();
  }, reducedMotion ? 0 : 140);
}

function finishRecap() {
  if (!layer || !layer.classList.contains('is-open')) return;
  if (tickFrame) { window.cancelAnimationFrame(tickFrame); tickFrame = 0; }
  layer.classList.remove('is-open');
  layer.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  const trigger = activeTrigger;
  activeTrigger = null;
  if (trigger && trigger.isConnected) {
    bypass = true;
    try {
      if (trigger.matches('[data-action="complete-lesson"]')) trigger.click();
      else if (typeof trigger.getAttribute('onclick') === 'string' && /completeAndNext/.test(trigger.getAttribute('onclick'))) {
        if (typeof completeAndNext === 'function') completeAndNext();
        else trigger.click();
      } else {
        trigger.click();
      }
    } catch (_) {
      trigger.click();
    }
    bypass = false;
  }
}

function boot() {
  if (window.__idilewaRecapBooted) return;
  window.__idilewaRecapBooted = true;

  const observer = new MutationObserver(() => trackStage());
  const startObserving = () => {
    const learning = document.getElementById('learning');
    if (learning) observer.observe(learning, { childList: true, subtree: true });
    trackStage();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  else startObserving();

  document.addEventListener('click', (event) => {
    if (bypass) return;
    if (!(event.target instanceof Element)) return;

    const legacyBtn = event.target.closest('button[onclick="completeAndNext()"]');
    if (legacyBtn) {
      if (!legacyBtn.offsetParent) return;
      // Only celebrate a correct answer. Other clicks fall through to the lesson logic.
      if (!document.querySelector('#quiz .quizChoice.good')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openRecap(legacyBtn, readLessonInfo());
      return;
    }

    const appBtn = event.target.closest('[data-action="complete-lesson"]');
    if (appBtn) {
      if (appBtn.disabled) return;
      const label = (appBtn.textContent || '').toLowerCase();
      if (label.includes('complete') && !label.includes('mark')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const langId = appBtn.dataset.lang || '';
      const langMap = { yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa', sw: 'Kiswahili' };
      const info = {
        langName: langMap[langId] || langId || 'Subject',
        level: appBtn.dataset.level || '',
        age: '',
        stage: 0,
        word: '',
        meaning: '',
        stageCount: 20,
      };
      openRecap(appBtn, info);
    }
  }, true);
}

boot();
