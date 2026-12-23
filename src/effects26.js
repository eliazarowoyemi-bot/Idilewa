/*
 * Ìdíléwa homepage: 26-effect motion and tactile UI system.
 *
 * Every effect is wired to the section where it helps learning or touch
 * feedback. The module only observes and decorates existing markup; it does
 * not change lesson, game, tutor, sound or score logic.
 */

import confetti from 'canvas-confetti';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const byId = (id) => document.getElementById(id);

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reduce = reduceQuery.matches;
reduceQuery.addEventListener?.('change', (event) => {
  reduce = event.matches;
  if (reduce) resetMotion();
});

function resetMotion() {
  $$('.fx-stagger-in, .fx-chip-in, .fx-wiggle, .fx-seq-highlight, .fx-btn-highlight, .fx-milestone').forEach((el) => {
    el.classList.remove('fx-stagger-in', 'fx-chip-in', 'fx-wiggle', 'fx-seq-highlight', 'fx-btn-highlight', 'fx-milestone');
  });
  const heroImg = $('.hero .heroIllustration');
  if (heroImg) heroImg.style.transform = '';
  $$('.fx-seq-banner').forEach((el) => el.remove());
}

/* ------------------------------------------------------------------ */
/* 21. Sound: zero-latency Web Audio UI sounds                         */
/* ------------------------------------------------------------------ */

const MUTE_KEY = 'idilewa-fx-muted';
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  muted = false;
}

let audioCtx = null;

function audioEngine() {
  if (!audioCtx) {
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) return null;
    try {
      audioCtx = new Engine();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(freq, start, duration, type = 'sine', gain = 0.045, endFreq = null) {
  if (muted) return;
  const ctx = audioEngine();
  if (!ctx) return;
  try {
    const at = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), at + duration);
    vol.gain.setValueAtTime(0.0001, at);
    vol.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.03);
  } catch {
    /* audio is optional */
  }
}

function sfx(name) {
  if (muted) return;
  switch (name) {
    case 'click':
      tone(640, 0, 0.045, 'triangle', 0.028, 520);
      break;
    case 'pop':
      tone(480, 0, 0.07, 'sine', 0.04, 720);
      break;
    case 'correct':
      tone(523.25, 0, 0.16, 'sine', 0.05);
      tone(659.25, 0.07, 0.16, 'sine', 0.05);
      tone(783.99, 0.14, 0.22, 'sine', 0.055);
      break;
    case 'wrong':
      tone(220, 0, 0.16, 'triangle', 0.055, 150);
      tone(150, 0.05, 0.12, 'sine', 0.035, 110);
      break;
    case 'lifeLost':
      tone(210, 0, 0.24, 'triangle', 0.06, 120);
      tone(82, 0.02, 0.3, 'sine', 0.07, 55);
      break;
    case 'fanfare':
      tone(523.25, 0, 0.2, 'triangle', 0.05);
      tone(659.25, 0.09, 0.2, 'triangle', 0.05);
      tone(783.99, 0.18, 0.22, 'triangle', 0.055);
      tone(1046.5, 0.28, 0.34, 'triangle', 0.06);
      tone(783.99, 0.28, 0.34, 'sine', 0.035);
      break;
    case 'milestone':
      tone(392, 0, 0.2, 'triangle', 0.05);
      tone(523.25, 0.1, 0.24, 'triangle', 0.05);
      tone(783.99, 0.2, 0.32, 'sine', 0.055);
      break;
    default:
      tone(600, 0, 0.04, 'triangle', 0.025, 520);
  }
}

const SOUND_ON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.3a7.6 7.6 0 0 1 0 11.4"/></svg>';
const SOUND_OFF_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="m16 9.5 5 5"/><path d="m21 9.5-5 5"/></svg>';

function soundToggleMarkup(extraClass = '') {
  return `<button type="button" class="fx-sound-toggle ${extraClass}" data-fx-sound aria-label="Mute sound effects" aria-pressed="${muted}" title="Sound effects">
    <span class="fx-sound-on">${SOUND_ON_ICON}</span>
    <span class="fx-sound-off">${SOUND_OFF_ICON}</span>
    <span class="fx-sound-label">${muted ? 'Sound off' : 'Sound on'}</span>
  </button>`;
}

function syncSoundToggles() {
  $$('[data-fx-sound]').forEach((button) => {
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? 'Unmute sound effects' : 'Mute sound effects');
    button.setAttribute('title', muted ? 'Sound effects are off' : 'Sound effects are on');
    const label = button.querySelector('.fx-sound-label');
    if (label) label.textContent = muted ? 'Sound off' : 'Sound on';
  });
}

function mountSoundToggles() {
  const stats = $('.app-stats');
  if (stats && !stats.querySelector('[data-fx-sound]')) {
    stats.insertAdjacentHTML('beforeend', soundToggleMarkup('fx-sound-top'));
  }
  const railFoot = $('.app-rail__foot');
  if (railFoot && !railFoot.querySelector('[data-fx-sound]')) {
    railFoot.insertAdjacentHTML('afterbegin', soundToggleMarkup('fx-sound-rail'));
  }
  syncSoundToggles();
}

function toggleSound() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    /* storage can be blocked */
  }
  syncSoundToggles();
  if (!muted) sfx('pop');
}

/* ------------------------------------------------------------------ */
/* Confetti helpers (6)                                                */
/* ------------------------------------------------------------------ */

function burstConfetti(anchor, { count = 74, spread = 76, scalar = 0.9, zIndex = 480 } = {}) {
  if (reduce) return;
  const target = anchor instanceof Element ? anchor : (document.querySelector('.app-topbar') || document.body);
  const rect = target.getBoundingClientRect();
  const originX = Math.min(0.9, Math.max(0.1, (rect.left + rect.width / 2) / Math.max(1, window.innerWidth)));
  const originY = Math.min(0.82, Math.max(0.16, (rect.top + rect.height / 2) / Math.max(1, window.innerHeight)));
  try {
    confetti({
      particleCount: count,
      spread,
      startVelocity: 34,
      gravity: 0.95,
      decay: 0.9,
      ticks: 170,
      scalar,
      origin: { x: originX, y: originY },
      colors: ['#2d8a4e', '#1b4332', '#b08968', '#f6c453', '#e8f6f0', '#ffffff'],
      disableForReducedMotion: true,
      zIndex,
    });
  } catch {
    /* confetti is decorative */
  }
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function wiggle(el, ms = 480) {
  if (!el || reduce) return;
  el.classList.remove('fx-wiggle');
  void el.offsetWidth;
  el.classList.add('fx-wiggle');
  clearTimeout(el._fxWiggleTimer);
  el._fxWiggleTimer = window.setTimeout(() => el.classList.remove('fx-wiggle'), ms);
}

function isShown(el) {
  if (!el) return false;
  return !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
}

function observeVisibility(section, onShow) {
  if (!section) return;
  let shown = isShown(section);
  if (shown) onShow();
  new MutationObserver(() => {
    const next = isShown(section);
    if (next && !shown) onShow();
    shown = next;
  }).observe(section, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
}

/* ------------------------------------------------------------------ */
/* 13. Parallax on the hero illustration                               */
/* ------------------------------------------------------------------ */

function setupParallax() {
  const img = $('.hero .heroIllustration');
  if (!img) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    const home = byId('home');
    if (reduce || !home || home.classList.contains('hidden')) {
      img.style.transform = '';
      return;
    }
    const depth = Math.max(-22, Math.min(22, window.scrollY * 0.075));
    img.style.transform = `translate3d(0, ${depth.toFixed(2)}px, 0) scale(1.04)`;
  };
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
}

/* ------------------------------------------------------------------ */
/* 16. Masked upward heading reveals                                   */
/* ------------------------------------------------------------------ */

function setupReveal() {
  const headings = $$('#home .hero h1, #academy > h1, #codeLab .labTop h1, #heritageLab .labTop h1');
  if (!headings.length) return;
  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('fx-revealed');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.15 })
    : null;
  headings.forEach((heading) => {
    if (heading.dataset.fxReveal === '1') return;
    heading.dataset.fxReveal = '1';
    const wrap = document.createElement('span');
    wrap.className = 'fx-reveal-wrap';
    const inner = document.createElement('span');
    inner.className = 'fx-reveal-inner';
    while (heading.firstChild) inner.appendChild(heading.firstChild);
    wrap.appendChild(inner);
    heading.appendChild(wrap);
    if (reduce) {
      heading.classList.add('fx-revealed');
      return;
    }
    if (observer) observer.observe(heading);
    else heading.classList.add('fx-revealed');
  });
}

/* ------------------------------------------------------------------ */
/* 7. Draw: winding connectors between the 20 stages and checkmarks    */
/* ------------------------------------------------------------------ */

let connectorFrame = 0;

function drawStageConnectors() {
  const stepsEl = byId('steps');
  if (!stepsEl) return;
  const steps = $$(':scope > .step', stepsEl);
  if (!steps.length) return;

  let svg = $(':scope > .fx-connectors', stepsEl);
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'fx-connectors');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    stepsEl.prepend(svg);
  }

  const box = stepsEl.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const width = stepsEl.clientWidth;
  const height = stepsEl.clientHeight;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const points = steps.map((step) => {
    const rect = step.getBoundingClientRect();
    return {
      x: rect.left - box.left + rect.width / 2,
      y: rect.top - box.top + rect.height / 2,
    };
  });

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const point = points[i];
    if (Math.abs(point.y - prev.y) < 6) {
      const mid = (prev.x + point.x) / 2;
      d += ` C ${mid.toFixed(1)} ${(prev.y - 16).toFixed(1)}, ${mid.toFixed(1)} ${(point.y + 16).toFixed(1)}, ${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    } else {
      const midY = (prev.y + point.y) / 2;
      d += ` C ${(prev.x + 22).toFixed(1)} ${midY.toFixed(1)}, ${(point.x - 22).toFixed(1)} ${midY.toFixed(1)}, ${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
    }
  }

  svg.classList.remove('is-drawn');
  svg.innerHTML = `<path class="fx-line-base" d="${d}"/><path class="fx-line" d="${d}"/>`;
  const line = svg.querySelector('.fx-line');
  if (!line) return;
  let length = 1200;
  try {
    length = Math.max(80, line.getTotalLength());
  } catch {
    length = 1200;
  }
  svg.style.setProperty('--fx-len', length.toFixed(1));
  if (reduce) {
    svg.classList.add('is-drawn');
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('is-drawn')));
}

function decorateSteps() {
  const stepsEl = byId('steps');
  if (!stepsEl) return;
  stepsEl.querySelectorAll('.fx-step-check').forEach((old) => old.remove());
  const active = $(':scope > .step.active', stepsEl);
  if (active) {
    if (!active.querySelector('.fx-step-check')) {
      const mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      mark.setAttribute('class', 'fx-step-check');
      mark.setAttribute('viewBox', '0 0 24 24');
      mark.setAttribute('aria-hidden', 'true');
      mark.innerHTML = '<path d="M5 12.5l4.2 4.2L19 6.8"/>';
      active.appendChild(mark);
    }
  }
  drawStageConnectors();
}

function setupStepsEffects() {
  const stepsEl = byId('steps');
  if (!stepsEl) return;
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      decorateSteps();
    });
  };
  new MutationObserver(schedule).observe(stepsEl, { childList: true });
  window.addEventListener('resize', () => {
    cancelAnimationFrame(connectorFrame);
    connectorFrame = requestAnimationFrame(drawStageConnectors);
  }, { passive: true });

  observeVisibility(byId('learning'), schedule);
  // Returning from full-screen lesson mode reveals the pathway again; redraw
  // connectors once the grid has real dimensions.
  new MutationObserver(() => {
    if (document.body.classList.contains('app-focus-mode')) return;
    if (!isShown(byId('learning'))) return;
    schedule();
    window.setTimeout(drawStageConnectors, 80);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const openLesson = () => {
    schedule();
    window.setTimeout(drawStageConnectors, 380);
  };
  wrapGlobal('renderLesson', openLesson);
  wrapGlobal('move', () => window.setTimeout(drawStageConnectors, 60));
  schedule();
}

/* ------------------------------------------------------------------ */
/* 8 & 11. Testimonial cross-fade and pause morph                      */
/* ------------------------------------------------------------------ */

function setupTestimonials() {
  const dots = byId('testDots');
  const slides = $$('#testTrack .testSlide');
  if (slides.length) {
    const sync = () => {
      let index = dots ? [...dots.children].findIndex((dot) => dot.classList.contains('active')) : 0;
      if (index < 0) index = 0;
      slides.forEach((slide, i) => slide.classList.toggle('fx-current', i === index));
    };
    if (dots) {
      new MutationObserver(sync).observe(dots, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    sync();
  }

  const pause = byId('testPause');
  if (pause) {
    pause.classList.add('fx-pause-btn');
    const syncPause = () => {
      pause.dataset.state = /^pause/i.test(pause.textContent.trim()) ? 'playing' : 'paused';
    };
    new MutationObserver(syncPause).observe(pause, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    syncPause();
  }
}

/* ------------------------------------------------------------------ */
/* 19 & 2. Tutor chat preview drawer (spring + blur + show/hide)       */
/* ------------------------------------------------------------------ */

function setupTutorDrawer() {
  const modal = byId('tutorModal');
  if (!modal) return;
  let closing = false;

  const originalOpen = window.openTutorChat;
  if (typeof originalOpen === 'function' && !originalOpen.__fx26) {
    const wrappedOpen = function openTutorChatFx(...args) {
      closing = false;
      modal.classList.remove('fx-closing');
      modal.classList.add('fx-open');
      const result = originalOpen.apply(this, args);
      sfx('click');
      return result;
    };
    wrappedOpen.__fx26 = true;
    window.openTutorChat = wrappedOpen;
  }

  const originalClose = window.closeTutorChat;
  if (typeof originalClose === 'function' && !originalClose.__fx26) {
    const wrappedClose = function closeTutorChatFx(...args) {
      if (closing) return undefined;
      if (reduce) {
        modal.classList.remove('fx-open', 'fx-closing');
        return originalClose.apply(this, args);
      }
      closing = true;
      modal.classList.add('fx-closing');
      window.setTimeout(() => {
        const result = originalClose.apply(this, args);
        modal.classList.remove('fx-closing', 'fx-open');
        closing = false;
        return result;
      }, 210);
      return undefined;
    };
    wrappedClose.__fx26 = true;
    window.closeTutorChat = wrappedClose;
  }

  const form = byId('tutorChatForm');
  if (form) {
    const guardEmpty = (event) => {
      const input = byId('tutorMessage');
      if (input && !input.value.trim()) {
        event.preventDefault();
        wiggle(input.closest('.tutorCompose') || input);
      }
    };
    form.addEventListener('submit', guardEmpty, true);
    form.querySelector('button[type="submit"]')?.addEventListener('click', guardEmpty, true);
  }
}

/* ------------------------------------------------------------------ */
/* 10. Accordion drawers expand smoothly                               */
/* ------------------------------------------------------------------ */

function animateAccordion(details) {
  if (reduce || !details.open) return;
  const body = details.querySelector(':scope > .id-acc-body');
  if (body && typeof body.animate === 'function') {
    const end = body.scrollHeight;
    if (!end) return;
    body.style.overflow = 'hidden';
    const anim = body.animate(
      [{ height: '0px', opacity: 0.35 }, { height: `${end}px`, opacity: 1 }],
      { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    anim.onfinish = () => {
      body.style.overflow = '';
    };
    anim.oncancel = () => {
      body.style.overflow = '';
    };
    return;
  }
  if (typeof details.animate === 'function') {
    const summary = details.querySelector(':scope > summary');
    const start = summary ? summary.offsetHeight : 0;
    const end = details.scrollHeight;
    if (end <= start) return;
    details.style.overflow = 'hidden';
    const anim = details.animate(
      [{ height: `${start}px`, opacity: 0.7 }, { height: `${end}px`, opacity: 1 }],
      { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    anim.onfinish = () => {
      details.style.overflow = '';
    };
    anim.oncancel = () => {
      details.style.overflow = '';
    };
  }
}

function setupAccordions() {
  $$('details').forEach((details) => {
    if (details.dataset.fxAccordion === '1') return;
    details.dataset.fxAccordion = '1';
    details.addEventListener('toggle', () => animateAccordion(details));
  });
}

/* ------------------------------------------------------------------ */
/* 19 & 23. Quick-topic chips, vocab stagger, tutor cards, game cards  */
/* ------------------------------------------------------------------ */

function applyStagger(items, { delay = 50, base = 520 } = {}) {
  if (!items.length || reduce) return;
  items.forEach((el, index) => {
    el.classList.remove('fx-stagger-in');
    el.style.setProperty('--fx-i', String(Math.min(index, 12)));
    clearTimeout(el._fxStaggerTimer);
  });
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      items.forEach((el, index) => {
        el.classList.add('fx-stagger-in');
        const wait = base + Math.min(index, 12) * delay + 140;
        el._fxStaggerTimer = window.setTimeout(() => el.classList.remove('fx-stagger-in'), wait);
      });
    });
  });
}

function animateChips() {
  const chips = $$('#aiChat .id-tutor-prompts button');
  if (!chips.length) return;
  chips.forEach((chip, index) => {
    chip.classList.remove('fx-chip-in');
    chip.style.setProperty('--fx-i', String(Math.min(index, 8)));
    clearTimeout(chip._fxChipTimer);
  });
  if (reduce) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      chips.forEach((chip, index) => {
        chip.classList.add('fx-chip-in');
        chip._fxChipTimer = window.setTimeout(() => chip.classList.remove('fx-chip-in'), 560 + Math.min(index, 8) * 50);
      });
    });
  });
}

function addParticles(host, count, spread = 'wide') {
  if (!host || host.querySelector(':scope > .fx-particles')) return;
  const layer = document.createElement('span');
  layer.className = 'fx-particles';
  layer.setAttribute('aria-hidden', 'true');
  const colors = ['#f6c453', '#7ab893', '#d8a47f', '#f3d58a', '#9bc9b3'];
  const positions = spread === 'heading'
    ? [[8, 22], [22, 62], [36, 18], [52, 54], [64, 26], [76, 68], [88, 30], [14, 78]]
    : [[12, 16], [30, 70], [46, 22], [62, 76], [74, 30], [86, 62], [22, 44], [54, 50], [92, 84]];
  for (let i = 0; i < count; i += 1) {
    const dot = document.createElement('i');
    dot.className = 'fx-particle';
    const pos = positions[i % positions.length];
    dot.style.setProperty('--fx-x', `${pos[0] + ((i * 7) % 5) - 2}%`);
    dot.style.setProperty('--fx-y', `${pos[1] + ((i * 5) % 7) - 3}%`);
    dot.style.setProperty('--fx-s', `${4 + (i % 4)}px`);
    dot.style.setProperty('--fx-d', `${3.6 + (i % 5) * 0.5}s`);
    dot.style.setProperty('--fx-delay', `${(i * 0.45) % 3}s`);
    dot.style.setProperty('--fx-c', colors[i % colors.length]);
    layer.appendChild(dot);
  }
  host.appendChild(layer);
}

function decorateGameCards() {
  const cards = $$('.game-directory-card');
  cards.forEach((card) => {
    const title = (card.querySelector('h3')?.textContent || '').trim();
    if (/orbit breaker/i.test(title) && !card.classList.contains('fx-orbit-card')) {
      card.classList.add('fx-orbit-card');
      const icon = card.firstElementChild;
      if (icon && !icon.classList.contains('fx-orbit-icon')) {
        icon.classList.add('fx-orbit-icon');
        const dot = document.createElement('span');
        dot.className = 'fx-orbit-dot';
        dot.setAttribute('aria-hidden', 'true');
        icon.appendChild(dot);
      }
    }
    if (/super adventure/i.test(title)) {
      card.classList.add('fx-super-card');
      addParticles(card, 8, 'wide');
    }
  });
  const journey = $('.journeyHero');
  if (journey) {
    const copy = journey.querySelector('.journeyHeroCopy') || journey;
    addParticles(journey, 8, 'heading');
    copy.dataset.fxParticles = '1';
  }
}

function setupGameCards() {
  decorateGameCards();
  observeVisibility(byId('codeLab'), () => {
    decorateGameCards();
    applyStagger($$('.game-directory-card'), { delay: 50 });
  });
  observeVisibility(byId('tutors'), () => {
    applyStagger($$('#tutors .tutorCard'), { delay: 55 });
  });
  observeVisibility(byId('aiChat'), animateChips);
  const vocab = byId('academyVocab');
  if (vocab) {
    const staggerVocab = () => applyStagger($$('button', vocab), { delay: 45, base: 480 });
    new MutationObserver(() => {
      if (isShown(byId('codeLab'))) staggerVocab();
    }).observe(vocab, { childList: true });
    observeVisibility(byId('codeLab'), staggerVocab);
    if ($$('button', vocab).length && isShown(byId('codeLab'))) staggerVocab();
  }
  const grid = $('.game-directory-grid');
  if (grid) {
    new MutationObserver(() => decorateGameCards()).observe(grid, { childList: true });
  }
}

function setupVocabDrawerFx() {
  const drawer = byId('p3VocabDrawer');
  if (!drawer) return;
  const staggerItems = () => {
    if (!drawer.classList.contains('is-open')) return;
    applyStagger($$('.p3-vocab-item', drawer), { delay: 45, base: 300 });
  };
  new MutationObserver(staggerItems).observe(drawer, {
    attributes: true,
    attributeFilter: ['class'],
    childList: true,
  });
}

/* Bounce completed nodes on the redesigned 20-stage path and keep their
   stage percentage rolling like the older step list. */
function setupP2PathFx() {
  const mount = byId('p2PathMount');
  if (!mount) return;
  let seen = mount.querySelectorAll('.p2-node--completed').length;
  const scan = () => {
    const done = $$('.p2-node--completed', mount);
    if (done.length > seen) {
      done.slice(seen).forEach((node) => {
        if (reduce) return;
        node.classList.remove('fx-milestone');
        void node.offsetWidth;
        node.classList.add('fx-milestone');
        window.setTimeout(() => node.classList.remove('fx-milestone'), 1700);
      });
    }
    seen = done.length;
    setupTickers();
  };
  new MutationObserver(scan).observe(mount, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  setupTickers();
}

/* ------------------------------------------------------------------ */
/* 22 & 15. Swap morph, retry spin and record pulse                    */
/* ------------------------------------------------------------------ */

function setupSwapButton() {
  const button = document.querySelector('#studio button[onclick="swap()"]');
  if (!button || button.dataset.fxSwap === '1') return;
  button.dataset.fxSwap = '1';
  button.classList.add('fx-swap-btn');
  button.innerHTML = '<span class="fx-swap-icon" aria-hidden="true">⇄</span><span>Swap direction</span>';
  button.addEventListener('click', () => {
    button.classList.toggle('is-swapped');
    button.classList.add('fx-morphing');
    window.setTimeout(() => button.classList.remove('fx-morphing'), 460);
  });
}

function spinRetryIcon(button) {
  const icon = button.querySelector('.fx-retry-icon');
  if (!icon || reduce) return;
  icon.classList.remove('is-spinning');
  void icon.offsetWidth;
  icon.classList.add('is-spinning');
  clearTimeout(icon._fxSpinTimer);
  icon._fxSpinTimer = window.setTimeout(() => icon.classList.remove('is-spinning'), 640);
}

function setupRetryButtons() {
  $$('button').forEach((button) => {
    if (button.dataset.fxRetry === '1') return;
    if (!button.textContent.includes('↻')) return;
    button.dataset.fxRetry = '1';
    button.innerHTML = button.innerHTML.replace('↻', '<span class="fx-retry-icon" aria-hidden="true">↻</span>');
    button.addEventListener('click', () => spinRetryIcon(button));
  });
}

/* ------------------------------------------------------------------ */
/* 20. Fruit emoji tap shrink                                         */
/* ------------------------------------------------------------------ */

let wrappingFruit = false;

function wrapFruitScene() {
  const scene = byId('fruitScene');
  if (!scene || scene.querySelector('.fx-fruit-emoji') || wrappingFruit) return;
  const tokens = scene.textContent.trim().split(/\s+/).filter((token) => token && /\p{Extended_Pictographic}/u.test(token));
  if (!tokens.length) return;
  wrappingFruit = true;
  scene.replaceChildren(...tokens.map((token) => {
    const span = document.createElement('span');
    span.className = 'fx-fruit-emoji';
    span.setAttribute('role', 'img');
    span.setAttribute('aria-label', 'Fruit');
    span.textContent = token;
    return span;
  }));
  wrappingFruit = false;
}

function setupFruitEmoji() {
  const scene = byId('fruitScene');
  if (!scene) return;
  wrapFruitScene();
  new MutationObserver(() => {
    if (!wrappingFruit) wrapFruitScene();
  }).observe(scene, { childList: true, characterData: true, subtree: true });
  scene.addEventListener('click', (event) => {
    const emoji = event.target instanceof Element ? event.target.closest('.fx-fruit-emoji') : null;
    if (!emoji) return;
    sfx('pop');
    emoji.classList.add('is-pressed');
    window.setTimeout(() => emoji.classList.remove('is-pressed'), 150);
  });
}

/* ------------------------------------------------------------------ */
/* 6, 17 & 25. Fruit Maths / Science Lab / Lesson feedback             */
/* ------------------------------------------------------------------ */

let lastFruitChoice = null;
let lastDgChoice = null;
let seqTimers = [];

function clearSequenceTimers() {
  seqTimers.forEach((timer) => clearTimeout(timer));
  seqTimers = [];
}

function runFeedbackSequence(kind, anchor) {
  const root = kind === 'fruit' ? byId('fruit-maths') : byId('discoveryGames');
  if (!root) return;
  root.querySelectorAll('.fx-seq-banner').forEach((old) => old.remove());
  clearSequenceTimers();
  if (reduce) return;

  const host = kind === 'fruit' ? byId('fruitFeedback') : byId('dgCelebration');
  const banner = document.createElement('div');
  banner.className = 'fx-seq-banner';
  banner.setAttribute('role', 'status');
  banner.textContent = '🎊 ✨ 🎉 🌟 🎊 Fantastic!';
  if (host && host.parentElement) host.insertAdjacentElement('afterend', banner);
  else root.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('is-in'));

  if (anchor && anchor.isConnected) anchor.classList.add('fx-seq-highlight');

  seqTimers.push(window.setTimeout(() => {
    const next = kind === 'science'
      ? (byId('dgNext') || byId('dgStart'))
      : (root.querySelector('#fruitAnswers button:not([disabled]), #fruitStart'));
    if (next) next.classList.add('fx-btn-highlight');
  }, 900));

  seqTimers.push(window.setTimeout(() => {
    banner.remove();
    if (anchor) anchor.classList.remove('fx-seq-highlight');
    root.querySelectorAll('.fx-btn-highlight').forEach((button) => button.classList.remove('fx-btn-highlight'));
  }, 5200));
}

function setupFruitMathsFx() {
  const feedback = byId('fruitFeedback');
  const answers = byId('fruitAnswers');
  let lastText = feedback ? feedback.textContent.trim() : '';

  if (answers) {
    answers.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (button) lastFruitChoice = button;
    });
  }

  if (feedback) {
    const handle = () => {
      const text = feedback.textContent.trim();
      if (text === lastText) return;
      const previous = lastText;
      lastText = text;
      if (/excellent/i.test(text) && !/excellent/i.test(previous)) {
        burstConfetti(byId('fruitScene') || feedback, { count: 68, spread: 78 });
        sfx('fanfare');
        runFeedbackSequence('fruit', lastFruitChoice);
      } else if (/try again/i.test(text) && !/try again/i.test(previous)) {
        sfx('wrong');
        wiggle(lastFruitChoice || feedback);
      } else if (/time is up/i.test(text) && !/time is up/i.test(previous)) {
        sfx('lifeLost');
      }
    };
    new MutationObserver(handle).observe(feedback, { childList: true, characterData: true, subtree: true });
  }
}

function setupScienceLabFx() {
  const root = byId('discoveryGames');
  if (!root) return;
  const choices = byId('dgChoices');
  const message = byId('dgMessage');
  const celebration = byId('dgCelebration');

  if (choices) {
    choices.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (button) lastDgChoice = button;
    });
  }

  let lastMsg = message ? message.textContent.trim() : '';
  if (message) {
    const handle = () => {
      const text = message.textContent.trim();
      if (text === lastMsg) return;
      const previous = lastMsg;
      lastMsg = text;
      if (/not quite/i.test(text) && !/not quite/i.test(previous)) {
        sfx('wrong');
        wiggle(lastDgChoice || byId('dgChoices') || message);
      } else if (/^correct/i.test(text) && !/^correct/i.test(previous)) {
        sfx('correct');
      } else if (/time is up/i.test(text) && !/time is up/i.test(previous)) {
        sfx('wrong');
      }
    };
    new MutationObserver(handle).observe(message, { childList: true, characterData: true, subtree: true });
  }

  if (celebration) {
    new MutationObserver(() => {
      if (!celebration.hidden && celebration.dataset.fxAnnounced !== '1') {
        celebration.dataset.fxAnnounced = '1';
        burstConfetti(celebration, { count: 110, spread: 92, scalar: 1 });
        sfx('fanfare');
        runFeedbackSequence('science', null);
      } else if (celebration.hidden) {
        celebration.dataset.fxAnnounced = '';
      }
    }).observe(celebration, { attributes: true, attributeFilter: ['hidden'] });
  }
}

function wrapGlobal(name, after) {
  const original = window[name];
  if (typeof original !== 'function' || original.__fx26Wrapped) return;
  const wrapped = function fx26Global(...args) {
    const result = original.apply(this, args);
    try {
      after(result, args);
    } catch {
      /* effects never break the underlying action */
    }
    return result;
  };
  wrapped.__fx26Wrapped = true;
  window[name] = wrapped;
}

function progressCount() {
  const data = window.__idAppBridge?.getProgress?.() || {};
  return Object.values(data).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
}

function setupAcademyFx() {
  wrapGlobal('answer', (result, args) => {
    const button = args[0];
    const correct = Boolean(args[1]);
    if (correct) {
      sfx('correct');
    } else {
      sfx('wrong');
      wiggle(button instanceof Element ? button : $('.quizChoice.bad'));
    }
  });

  const originalComplete = window.completeAndNext;
  if (typeof originalComplete === 'function' && !originalComplete.__fx26Wrapped) {
    const wrappedComplete = function completeAndNextFx(...args) {
      const beforeStage = Number(window.__idAppBridge?.getStage?.() ?? 0);
      const beforeProgress = progressCount();
      const result = originalComplete.apply(this, args);
      try {
        const afterStage = Number(window.__idAppBridge?.getStage?.() ?? 0);
        const afterProgress = progressCount();
        if (afterProgress > beforeProgress || afterStage !== beforeStage) {
          const activeStep = $('.step.active');
          if (activeStep) {
            activeStep.classList.add('fx-milestone');
            window.setTimeout(() => activeStep.classList.remove('fx-milestone'), 1700);
          }
          burstConfetti(activeStep || $('.journeyHero') || $('.panel.lesson'), { count: 90, spread: 88 });
          sfx('milestone');
          sfx('fanfare');
        }
      } catch {
        /* effects never block the lesson flow */
      }
      return result;
    };
    wrappedComplete.__fx26Wrapped = true;
    window.completeAndNext = wrappedComplete;
  }
}

function setupSharedQuizFx() {
  const overlay = byId('idilewaSharedQuiz');
  if (!overlay) return;
  let wasOpen = overlay.getAttribute('aria-hidden') === 'false';

  const pulseHearts = () => {
    const targets = $$('.app-stat--heart, .app-focus-hearts');
    targets.forEach((heart) => {
      heart.classList.remove('fx-heart-loss');
      void heart.offsetWidth;
      heart.classList.add('fx-heart-loss');
      window.setTimeout(() => heart.classList.remove('fx-heart-loss'), 2100);
    });
  };

  new MutationObserver(() => {
    const open = overlay.getAttribute('aria-hidden') === 'false';
    if (open && !wasOpen) {
      pulseHearts();
      sfx('lifeLost');
      const heading = overlay.querySelector('.qcard h2');
      if (heading) {
        window.setTimeout(() => wiggle(heading, 520), 140);
      }
    }
    wasOpen = open;
  }).observe(overlay, { attributes: true, attributeFilter: ['aria-hidden'] });

  const feedback = byId('sharedFeedback');
  if (feedback) {
    let last = feedback.textContent.trim();
    new MutationObserver(() => {
      const text = feedback.textContent.trim();
      if (text === last) return;
      const previous = last;
      last = text;
      if (/^correct!/i.test(text) && !/^correct!/i.test(previous)) {
        sfx('correct');
        burstConfetti(byId('sharedContinue') || overlay, { count: 42, spread: 64, scalar: 0.8 });
      } else if (/^the correct answer/i.test(text) && !/^the correct answer/i.test(previous)) {
        sfx('wrong');
      }
    }).observe(feedback, { childList: true, characterData: true, subtree: true });
  }

  const answers = byId('sharedAnswers');
  if (answers) {
    new MutationObserver(() => {
      answers.querySelectorAll('button.wrong').forEach((button) => {
        if (button.dataset.fxWiggled === '1') return;
        button.dataset.fxWiggled = '1';
        wiggle(button);
      });
      answers.querySelectorAll('button.correct').forEach((button) => {
        if (button.dataset.fxCorrect === '1') return;
        button.dataset.fxCorrect = '1';
        button.classList.add('fx-seq-highlight');
      });
    }).observe(answers, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
}

/* ------------------------------------------------------------------ */
/* 19 & 25. Tutor empty-submit wiggle                                  */
/* ------------------------------------------------------------------ */

function setupTutorEmptyWiggle() {
  const send = $('#aiChat .chatControls button.primary');
  const input = byId('chatInput');
  if (send && input) {
    send.addEventListener('click', () => {
      if (input.value.trim()) return;
      wiggle(input.closest('.chatControls'));
      wiggle(input);
    }, true);
  }
  if (input) {
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || input.value.trim()) return;
      wiggle(input.closest('.chatControls'));
      wiggle(input);
    }, true);
  }
}

/* ------------------------------------------------------------------ */
/* 24. Rolling number tickers                                          */
/* ------------------------------------------------------------------ */

const TICKER_SELECTOR = [
  '[data-mirror="points"]',
  '[data-mirror="streak"]',
  '[data-mirror="hearts"]',
  '#fruitScore',
  '#fruitRound',
  '#fruitTime',
  '#dgMemoryCountdown',
  '#percentBadge',
  '#stageCounter',
  '#journeyAge',
  '.app-focus-percent',
  '.p2-path-pct',
  '#p3ArenaPoints',
  '#p3ArenaStreak',
  '#p3ArenaTimer',
].join(', ');

function rollValue(el, newText) {
  const oldText = el._fxShown;
  if (oldText === newText) return;
  el._fxShown = newText;
  if (reduce || !oldText || !newText) {
    el.textContent = newText;
    return;
  }
  el.classList.add('fx-ticker');
  el.innerHTML = `<span class="fx-tick-out">${escapeHtml(oldText)}</span><span class="fx-tick-in">${escapeHtml(newText)}</span>`;
  clearTimeout(el._fxTickerTimer);
  el._fxTickerTimer = window.setTimeout(() => {
    el.classList.remove('fx-ticker');
    if (el.querySelector('.fx-tick-in')) el.textContent = newText;
  }, 430);
}

function setupTicker(el) {
  if (!el || el.dataset.fxTicker === '1') return;
  el.dataset.fxTicker = '1';
  el._fxShown = el.textContent.trim();
  new MutationObserver(() => {
    const current = (el.querySelector('.fx-tick-in')?.textContent ?? el.textContent).trim();
    if (current === el._fxShown) return;
    rollValue(el, current);
  }).observe(el, { childList: true, characterData: true, subtree: true });
}

function setupFocusPercent() {
  const pairs = [
    ['lessonFocusTrack', 'lessonFocusProgress', 'fxLessonPercent'],
    ['gameFocusTrack', 'gameFocusProgress', 'fxGamePercent'],
  ];
  pairs.forEach(([trackId, barId, percentId]) => {
    const track = byId(trackId);
    const bar = byId(barId);
    if (!track || !bar) return;
    const barHost = track.closest('.app-focus-bar');
    let percent = byId(percentId);
    if (!percent && barHost) {
      percent = document.createElement('span');
      percent.id = percentId;
      percent.className = 'app-focus-percent';
      percent.setAttribute('aria-hidden', 'true');
      const hearts = barHost.querySelector('.app-focus-hearts');
      barHost.insertBefore(percent, hearts || null);
      const initial = Math.round(parseFloat(bar.style.width) || Number(track.getAttribute('aria-valuenow')) || 0);
      percent.textContent = `${initial}%`;
    }
    if (!percent) return;
    setupTicker(percent);
    const update = () => {
      const value = Math.round(parseFloat(bar.style.width) || Number(track.getAttribute('aria-valuenow')) || 0);
      const next = `${value}%`;
      const current = (percent.querySelector('.fx-tick-in')?.textContent ?? percent.textContent).trim();
      if (current === next) return;
      rollValue(percent, next);
      percent._fxShown = next;
    };
    new MutationObserver(update).observe(bar, { attributes: true, attributeFilter: ['style'] });
    new MutationObserver(update).observe(track, { attributes: true, attributeFilter: ['aria-valuenow'] });
  });
}

function setupTickers() {
  setupFocusPercent();
  $$(TICKER_SELECTOR).forEach(setupTicker);
}

/* ------------------------------------------------------------------ */
/* 5. Accent colours follow the language selector                      */
/* ------------------------------------------------------------------ */

const LANG_CODES = { yo: 'yo', ig: 'ig', ha: 'ha', sw: 'sw' };
const NAME_CODES = { 'Yorùbá': 'yo', Igbo: 'ig', Hausa: 'ha', Swahili: 'sw', Kiswahili: 'sw' };

function applyAccent(code) {
  const safe = LANG_CODES[String(code || '').toLowerCase()] || 'yo';
  if (document.body.dataset.fxLang === safe) return;
  document.body.dataset.fxLang = safe;
  document.body.classList.add('fx-color-switching');
  window.setTimeout(() => document.body.classList.remove('fx-color-switching'), 380);
}

function setupLanguageAccent() {
  const initial = byId('academyLanguage')?.value || 'yo';
  document.body.dataset.fxLang = LANG_CODES[String(initial).toLowerCase()] || 'yo';
  const codeFromSelect = (select) => {
    if (!select) return null;
    if (select.id === 'academyLanguage' || select.id === 'dgLang' || select.id === 'fruitLanguage') {
      return LANG_CODES[String(select.value).toLowerCase()] || null;
    }
    if (select.id === 'appLanguage' || select.id === 'studioLang') {
      return NAME_CODES[select.value] || null;
    }
    if (select.id === 'aiLang') {
      return NAME_CODES[select.value] || null;
    }
    return null;
  };
  ['appLanguage', 'studioLang', 'aiLang', 'academyLanguage', 'dgLang', 'fruitLanguage'].forEach((id) => {
    const select = byId(id);
    if (!select) return;
    select.addEventListener('change', () => {
      const code = codeFromSelect(select);
      if (code) applyAccent(code);
    });
  });
  new MutationObserver(() => {
    const code = codeFromSelect(byId('academyLanguage'));
    if (code) applyAccent(code);
  }).observe(byId('academyLanguage') || document.body, { attributes: true, attributeFilter: ['value'] });

  // Brief spring on pills and cards when choices change colour.
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('.tutorFilters button, .dgTabs button, .discoverTab, .app-subtab, .app-tab, #academy .card, #homeLanguages .card, .quizChoice')
      : null;
    if (!target || reduce) return;
    target.classList.remove('fx-color-pop');
    void target.offsetWidth;
    target.classList.add('fx-color-pop');
    window.setTimeout(() => target.classList.remove('fx-color-pop'), 380);
  }, true);
}

/* ------------------------------------------------------------------ */
/* Global click sounds, record pulse, retry spin, mute toggle          */
/* ------------------------------------------------------------------ */

function setupGlobalPointerFx() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const soundToggle = target.closest('[data-fx-sound]');
    if (soundToggle) {
      toggleSound();
      return;
    }

    const record = target.closest('#studio button[onclick*="recordDemo"]');
    if (record) {
      record.classList.add('is-recording');
      clearTimeout(record._fxRecTimer);
      record._fxRecTimer = window.setTimeout(() => record.classList.remove('is-recording'), 2400);
    }

    const actionable = target.closest('button, [role="button"], .card, .step, .tutorCard, .game-directory-card, .quizChoice, .app-tab, .app-subtab, sakuga-button, a.id-btn');
    if (actionable && !actionable.disabled && !actionable.matches('.app-focus-close, .testNav, .testDots button')) {
      sfx('click');
    }
  }, true);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

let bootTries = 0;

function initEffects26() {
  if (document.body.dataset.fx26 === '1') return;
  if (!document.body.classList.contains('app-ready')) {
    bootTries += 1;
    if (bootTries < 90) window.setTimeout(initEffects26, 50);
    return;
  }
  document.body.dataset.fx26 = '1';

  const run = (fn) => {
    try {
      fn();
    } catch {
      /* one effect must never block the rest */
    }
  };

  run(mountSoundToggles);
  run(setupGlobalPointerFx);
  run(setupLanguageAccent);
  run(setupParallax);
  run(setupReveal);
  run(setupStepsEffects);
  run(setupTestimonials);
  run(setupTutorDrawer);
  run(setupAccordions);
  run(setupGameCards);
  run(setupVocabDrawerFx);
  run(setupP2PathFx);
  run(setupSwapButton);
  run(setupRetryButtons);
  run(setupFruitEmoji);
  run(setupFruitMathsFx);
  run(setupScienceLabFx);
  run(setupAcademyFx);
  run(setupSharedQuizFx);
  run(setupTutorEmptyWiggle);
  run(setupTickers);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEffects26, { once: true });
} else {
  window.setTimeout(initEffects26, 0);
}
window.setTimeout(initEffects26, 600);
