const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SEEN_KEY = 'idilewa-splash-seen-v1';
const WORD = 'Ìdíléwa';

function injectStyles() {
  if (document.getElementById('id-splash-style')) return;
  const style = document.createElement('style');
  style.id = 'id-splash-style';
  style.textContent = `
    .id-splash {
      position: fixed;
      inset: 0;
      z-index: 100000;
      display: grid;
      place-items: center;
      background: #07130E;
      color: #FFFFFF;
      font-family: 'Plus Jakarta Sans','Inter',system-ui,sans-serif;
      overflow: hidden;
      opacity: 1;
      transition: opacity 520ms cubic-bezier(0.22, 1, 0.36, 1) 80ms;
      -webkit-tap-highlight-color: transparent;
      cursor: pointer;
    }
    .id-splash::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      width: min(78vw, 460px);
      height: min(78vw, 460px);
      border-radius: 50%;
      background: radial-gradient(circle, rgba(27, 67, 50, 0.85) 0%, rgba(27, 67, 50, 0.25) 42%, rgba(7, 19, 14, 0) 70%);
      transform: translate(-50%, -50%) scale(0.7);
      opacity: 0;
      animation: idSplashGlow 1200ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both;
      pointer-events: none;
    }
    @keyframes idSplashGlow {
      0% { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
      60% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
      100% { opacity: 0.75; transform: translate(-50%, -50%) scale(0.94); }
    }
    .id-splash.is-exiting { opacity: 0; }
    .id-splash.is-exiting::before { opacity: 0; transition: opacity 380ms cubic-bezier(0.22, 1, 0.36, 1); }

    .id-splash__brand {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      will-change: transform, filter, opacity;
      transform-origin: 50% 50%;
      animation: idSplashBrandFloat 1700ms cubic-bezier(0.22, 1, 0.36, 1) both;
      transition: filter 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 460ms cubic-bezier(0.22, 1, 0.36, 1), transform 540ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-splash.is-exiting .id-splash__brand {
      filter: blur(18px);
      opacity: 0;
      transform: scale(1.09);
      animation: none;
    }
    .id-splash.is-skip .id-splash__brand {
      filter: blur(8px);
      opacity: 0;
      transform: scale(1.03);
      animation: none;
      transition: filter 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes idSplashBrandFloat {
      0% { transform: scale(1); }
      38% { transform: scale(1); }
      55% { transform: scale(1.025); }
      70% { transform: scale(1); }
      100% { transform: scale(1.012); }
    }

    .id-splash__mark {
      display: grid;
      place-items: center;
      flex: 0 0 auto;
      width: clamp(56px, 15vw, 76px);
      height: clamp(56px, 15vw, 76px);
      opacity: 0;
      animation: idSplashMarkIn 540ms cubic-bezier(0.22, 1, 0.36, 1) 60ms both;
      filter: drop-shadow(0 0 18px rgba(255, 255, 255, 0.16));
    }
    .id-splash__mark svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .id-splash__ring {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: idSplashDraw 700ms cubic-bezier(0.22, 1, 0.36, 1) 60ms both;
    }
    .id-splash__leaf {
      transform-origin: 20px 26px;
      opacity: 0;
      animation: idSplashLeaf 520ms cubic-bezier(0.22, 1, 0.36, 1) 300ms both;
    }
    @keyframes idSplashMarkIn {
      0% { opacity: 0; transform: scale(0.68); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes idSplashDraw {
      to { stroke-dashoffset: 0; }
    }
    @keyframes idSplashLeaf {
      0% { opacity: 0; transform: scale(0.4) rotate(-30deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }

    .id-splash__word {
      display: inline-flex;
      align-items: center;
      overflow: hidden;
      white-space: nowrap;
      width: 0;
      margin-left: 0;
      opacity: 0;
      transition: width 620ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms linear;
    }
    .id-splash.is-word .id-splash__word {
      margin-left: clamp(10px, 2.6vw, 16px);
      opacity: 1;
    }
    .id-splash__word-inner {
      display: inline-block;
      font-size: clamp(38px, 10vw, 56px);
      line-height: 1.16;
      font-weight: 800;
      letter-spacing: -0.035em;
      color: #FFFFFF;
      transform: translateX(-14px);
      opacity: 0;
      transition: transform 640ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .id-splash.is-word .id-splash__word-inner {
      transform: translateX(0);
      opacity: 1;
      transition-delay: 90ms;
    }

    @media (prefers-reduced-motion: reduce) {
      .id-splash, .id-splash::before, .id-splash__brand, .id-splash__mark, .id-splash__ring, .id-splash__leaf, .id-splash__word, .id-splash__word-inner {
        animation: none !important;
        transition: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function markSvg() {
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <circle class="id-splash__ring" cx="32" cy="32" r="27" fill="none" stroke="#FFFFFF" stroke-width="5.5" pathLength="1" stroke-linecap="round" transform="rotate(-90 32 32)"/>
    <path class="id-splash__leaf" d="M24 39 C23 30, 30 24, 40 23 C41 32, 34 40, 24 39 Z" fill="#FFFFFF"/>
    <path class="id-splash__leaf" d="M26 37 C29 33, 33 29.5, 37 26.5" fill="none" stroke="#07130E" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}

function run() {
  if (reducedMotion) return;
  try {
    if (window.sessionStorage.getItem(SEEN_KEY)) return;
  } catch (_) { /* storage blocked: show once per load */ }

  injectStyles();

  const overlay = document.createElement('div');
  overlay.className = 'id-splash';
  overlay.id = 'idSplash';
  overlay.setAttribute('role', 'presentation');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `<div class="id-splash__brand">
    <span class="id-splash__mark">${markSvg()}</span>
    <span class="id-splash__word"><span class="id-splash__word-inner">${WORD}</span></span>
  </div>`;
  document.body.appendChild(overlay);

  const word = overlay.querySelector('.id-splash__word');
  const wordInner = overlay.querySelector('.id-splash__word-inner');
  const timers = [];
  let finished = false;

  const later = (fn, ms) => {
    timers.push(window.setTimeout(fn, ms));
  };

  // Start the word expansion once the mark has landed.
  later(() => {
    if (finished) return;
    const naturalWidth = Math.ceil(wordInner.getBoundingClientRect().width);
    word.style.width = `${naturalWidth}px`;
    overlay.classList.add('is-word');
  }, 460);

  function finish(skipped) {
    if (finished) return;
    finished = true;
    timers.forEach((id) => window.clearTimeout(id));
    try { window.sessionStorage.setItem(SEEN_KEY, '1'); } catch (_) { /* ignore */ }
    overlay.classList.add(skipped ? 'is-skip' : 'is-exiting');
    window.setTimeout(() => overlay.remove(), skipped ? 220 : 620);
  }

  // Full reveal timeline: mark in, morph to wordmark, hold, blur out.
  later(() => finish(false), 1850);

  overlay.addEventListener('click', () => finish(true), { once: true });
  const onKey = (event) => {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      window.removeEventListener('keydown', onKey, true);
      finish(true);
    }
  };
  window.addEventListener('keydown', onKey, true);
  later(() => window.removeEventListener('keydown', onKey, true), 1900);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', run, { once: true });
} else {
  run();
}
