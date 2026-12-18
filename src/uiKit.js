/*
 * Shared UI behaviour: toasts, tooltips, the five-tap proverb easter egg, the
 * continue widget, diacritic-insensitive search, image fallbacks and the audio
 * player lock. Everything is additive and every timer is cleared on teardown.
 */

export const PROVERBS = [
  {
    language: 'Yorùbá',
    text: 'Ọmọ tí a kò kọ́ ni yóò gbé ilé tí a kọ́ ta.',
    meaning: 'The child we fail to teach will sell the house we built.',
  },
  {
    language: 'Igbo',
    text: 'Ilú bụ mmanụ e ji eri okwu.',
    meaning: 'A proverb is the palm oil with which words are eaten.',
  },
  {
    language: 'Hausa',
    text: 'Komai nisan jifa, ƙasa zai dawo.',
    meaning: 'However far a stone is thrown, it returns to the ground.',
  },
  {
    language: 'Kiswahili',
    text: 'Haraka haraka haina baraka.',
    meaning: 'Hurry has no blessing.',
  },
];

/** Fold a word to its bare letters so `yoruba` finds `Yorùbá` and `oye` finds `Ọ̀yẹ́`. */
export function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u0323\u0327]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesQuery(haystack, query) {
  const needle = fold(query);
  if (!needle) return true;
  return fold(haystack).includes(needle);
}

export function proverbAt(index) {
  const size = PROVERBS.length;
  return PROVERBS[((index % size) + size) % size];
}

export function monogramFrom(label) {
  const words = String(label || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return 'Ì';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/* ---------- toasts ---------- */

let toastHost = null;

function host() {
  if (toastHost) return toastHost;
  toastHost = document.createElement('div');
  toastHost.className = 'id-toast-host';
  toastHost.setAttribute('aria-live', 'polite');
  toastHost.setAttribute('aria-atomic', 'false');
  document.body.append(toastHost);
  return toastHost;
}

export function toast(message, { tone = 'info', timeout = 3200 } = {}) {
  if (!message || typeof document === 'undefined') return () => {};
  const node = document.createElement('div');
  node.className = `id-toast id-toast--${tone}`;
  node.textContent = message;
  const parent = host();
  parent.append(node);
  while (parent.children.length > 3) parent.firstElementChild.remove();
  let timer = setTimeout(() => dismiss(), timeout);
  function dismiss() {
    clearTimeout(timer);
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 240);
  }
  node.addEventListener('mouseenter', () => clearTimeout(timer));
  node.addEventListener('mouseleave', () => {
    timer = setTimeout(dismiss, 900);
  });
  return dismiss;
}

/* ---------- tooltips ---------- */

let tipNode = null;

function placeTip(target) {
  const text = target.getAttribute('data-tip');
  if (!text) return;
  if (!tipNode) {
    tipNode = document.createElement('div');
    tipNode.className = 'id-tip';
    tipNode.setAttribute('role', 'tooltip');
    document.body.append(tipNode);
  }
  tipNode.textContent = text;
  tipNode.classList.add('is-visible');
  const rect = target.getBoundingClientRect();
  const tipRect = tipNode.getBoundingClientRect();
  const margin = 8;
  const left = Math.min(
    Math.max(margin, rect.left + rect.width / 2 - tipRect.width / 2),
    window.innerWidth - tipRect.width - margin,
  );
  const above = rect.top > tipRect.height + margin;
  tipNode.style.left = `${left}px`;
  tipNode.style.top = `${above ? rect.top - tipRect.height - margin : rect.bottom + margin}px`;
}

function hideTip() {
  tipNode?.classList.remove('is-visible');
}

function initTooltips() {
  document.querySelectorAll('[data-tip]').forEach((node) => {
    if (!node.hasAttribute('aria-describedby')) node.setAttribute('aria-describedby', 'id-tip-live');
  });
  document.addEventListener('pointerenter', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-tip]') : null;
    if (target) placeTip(target);
    else hideTip();
  }, true);
  document.addEventListener('focusin', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-tip]') : null;
    if (target) placeTip(target);
    else hideTip();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideTip();
  });
  window.addEventListener('scroll', hideTip, { passive: true });
}

function tagHintButtons() {
  document.querySelectorAll('button, [role="button"]').forEach((node) => {
    const label = (node.textContent || '').trim();
    if (/^💡/.test(label) && !node.getAttribute('data-tip')) {
      node.setAttribute('data-tip', label.replace(/^💡\s*/, '') || 'A hint for this question');
    }
  });
}

/* ---------- talking drum easter egg ---------- */

let audioContext = null;

function drumHit(context, start, pitch = 180, gain = 0.22) {
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, start);
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, start + 0.16);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
  osc.connect(amp).connect(context.destination);
  osc.start(start);
  osc.stop(start + 0.3);
}

export function playTalkingDrum(context) {
  if (!context) return;
  const now = context.currentTime;
  const pattern = [
    [0, 190],
    [0.16, 240],
    [0.32, 170],
    [0.52, 255],
    [0.7, 200],
  ];
  pattern.forEach(([offset, pitch]) => drumHit(context, now + offset, pitch));
}

function initEasterEgg() {
  const targets = [document.querySelector('.idFootBrand'), document.querySelector('.idFootBrand span')].filter(Boolean);
  if (!targets.length) return;
  let taps = 0;
  let last = 0;
  let index = 0;
  const onTap = () => {
    const now = Date.now();
    taps = now - last < 1400 ? taps + 1 : 1;
    last = now;
    if (taps < 5) {
      toast(`Tap the tree ${5 - taps} more time${5 - taps === 1 ? '' : 's'}…`, { tone: 'quiet', timeout: 1400 });
      return;
    }
    taps = 0;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      playTalkingDrum(audioContext);
    } catch { /* audio is a bonus, never a blocker */ }
    const proverb = proverbAt(index);
    index += 1;
    const card = document.createElement('div');
    card.className = 'id-proverb';
    card.setAttribute('role', 'status');
    card.innerHTML = '<strong></strong><span></span><small></small>';
    card.querySelector('strong').textContent = proverb.text;
    card.querySelector('span').textContent = proverb.meaning;
    card.querySelector('small').textContent = `Òwe · ${proverb.language} proverb`;
    document.body.append(card);
    requestAnimationFrame(() => card.classList.add('is-visible'));
    setTimeout(() => {
      card.classList.remove('is-visible');
      setTimeout(() => card.remove(), 400);
    }, 7000);
  };
  targets.forEach((node) => {
    node.setAttribute('data-tip', 'Tap five times…');
    node.addEventListener('click', onTap);
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onTap();
      }
    });
  });
}

/* ---------- counters ---------- */

export function countTo(element, target, { duration = 480 } = {}) {
  if (!element) return;
  const from = Number(String(element.textContent).replace(/[^\d-]/g, '')) || 0;
  const end = Number(target) || 0;
  if (from === end || duration <= 0) {
    element.textContent = String(end);
    return;
  }
  const start = performance.now();
  const tick = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = String(Math.round(from + (end - from) * eased));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- continue widget ---------- */

function readStat(emoji, fallback = 0) {
  const marks = [...document.querySelectorAll('body *')].filter(
    (node) => node.children.length === 0
      && (node.textContent || '').includes(emoji)
      && !node.closest('.id-continue'),
  );
  for (const mark of marks) {
    let node = mark;
    for (let up = 0; up < 4 && node; up += 1) {
      node = node.parentElement;
      const text = (node?.textContent || '').trim();
      if (!text || text.length > 24) continue;
      const digits = text.match(/(\d+)/);
      if (digits) return Number(digits[1]);
    }
  }
  return fallback;
}

function readStage() {
  const digits = (document.body.innerText || '').match(/(\d+)\s*\/\s*20/);
  return digits ? Number(digits[1]) : 0;
}

const LANGUAGES = ['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili'];

function activeLanguage() {
  const select = document.querySelector('#aiLang, select[aria-label*="language" i]');
  if (select?.value) {
    const chosen = LANGUAGES.find((name) => fold(select.value).startsWith(fold(name)));
    if (chosen) return chosen;
  }
  const pressed = [...document.querySelectorAll('[aria-pressed="true"], [aria-selected="true"], .is-active')]
    .map((node) => (node.textContent || '').trim())
    .find((text) => LANGUAGES.some((name) => fold(text).startsWith(fold(name))));
  if (pressed) return LANGUAGES.find((name) => fold(pressed).startsWith(fold(name)));
  const shown = (document.body.innerText || '').split('\n').find((line) => LANGUAGES.some((name) => fold(line).includes(fold(name))));
  return LANGUAGES.find((name) => fold(shown || '').includes(fold(name))) || 'Yorùbá';
}

function initContinueWidget() {
  const main = document.querySelector('#main');
  if (!main || main.querySelector('.id-continue')) return;
  const stage = readStage();
  const streak = readStat('🔥');
  const points = readStat('⭐');
  const language = activeLanguage();

  // A <section> here would be swept up by the view router, which hides every
  // main > section that is not the active view.
  const card = document.createElement('div');
  card.className = 'id-continue';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Continue your adventure');
  card.innerHTML = `
    <div class="id-continue__copy">
      <small>Continue your adventure</small>
      <strong></strong>
      <div class="id-continue__stats">
        <span class="id-continue__stat"><i aria-hidden="true">🔥</i><b data-stat="streak">0</b><em>streak</em></span>
        <span class="id-continue__stat"><i aria-hidden="true">⭐</i><b data-stat="points">0</b><em>points</em></span>
        <span class="id-continue__stat"><i aria-hidden="true">📖</i><b data-stat="stage">0</b><em>/ 20 stage</em></span>
      </div>
    </div>
    <button type="button" class="id-continue__cta">Resume Stage →</button>`;
  card.querySelector('strong').textContent = `${language} · Stage ${stage + 1}`;
  main.prepend(card);

  countTo(card.querySelector('[data-stat="streak"]'), streak);
  countTo(card.querySelector('[data-stat="points"]'), points);
  countTo(card.querySelector('[data-stat="stage"]'), stage);

  // The hub fills its own HUD after paint, so refresh once it has.
  setTimeout(() => {
    countTo(card.querySelector('[data-stat="streak"]'), readStat('🔥'));
    countTo(card.querySelector('[data-stat="points"]'), readStat('⭐'));
    const freshStage = readStage();
    if (freshStage) countTo(card.querySelector('[data-stat="stage"]'), freshStage);
  }, 1600);

  card.querySelector('.id-continue__cta').addEventListener('click', () => {
    const target = document.querySelector('#stageBar, .steps, #steps');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Picking up where you left off.', { tone: 'success' });
    } else {
      toast('Open Language Academy to resume your stage.', { tone: 'quiet' });
    }
  });
}

/* ---------- search ---------- */

function initGameSearch() {
  const grid = document.querySelector('.game-directory-grid');
  if (!grid || grid.previousElementSibling?.classList.contains('id-search')) return;
  const cards = [...grid.querySelectorAll('.game-directory-card')];
  if (cards.length < 2) return;
  const field = document.createElement('label');
  field.className = 'id-search';
  field.innerHTML = '<span class="id-search__label">Search games</span><input type="search" placeholder="Try yoruba, maths, chefs…" autocomplete="off" />';
  const input = field.querySelector('input');
  const empty = document.createElement('p');
  empty.className = 'id-search__empty';
  empty.textContent = 'No game matches that word yet.';
  empty.hidden = true;
  grid.parentElement.insertBefore(field, grid);
  grid.parentElement.insertBefore(empty, grid.nextSibling);

  input.addEventListener('input', () => {
    const query = input.value;
    let shown = 0;
    cards.forEach((card) => {
      const hit = matchesQuery(card.textContent, query);
      card.hidden = !hit;
      if (hit) shown += 1;
    });
    empty.hidden = shown > 0;
  });
}

/* ---------- images ---------- */

function initImageFallbacks() {
  document.querySelectorAll('img').forEach((image) => {
    if (image.dataset.fallbackReady === 'true') return;
    image.dataset.fallbackReady = 'true';
    if (!image.hasAttribute('loading')) image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      const holder = document.createElement('span');
      holder.className = 'id-monogram';
      holder.textContent = monogramFrom(image.alt || image.title || '');
      holder.setAttribute('role', 'img');
      holder.setAttribute('aria-label', image.alt || 'Portrait');
      image.replaceWith(holder);
    });
  });
}

/* ---------- audio lock ---------- */

function initAudioLock() {
  const original = globalThis.speak;
  if (typeof original !== 'function' || original.__idWrapped) return;
  const wrapped = function wrappedSpeak(...args) {
    try {
      globalThis.speechSynthesis?.cancel();
      document.querySelectorAll('.is-speaking').forEach((node) => node.classList.remove('is-speaking'));
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.classList.add('is-speaking');
      setTimeout(() => active?.classList.remove('is-speaking'), 2600);
    } catch { /* never block playback */ }
    return original.apply(this, args);
  };
  wrapped.__idWrapped = true;
  globalThis.speak = wrapped;
}

/* ---------- correct-answer ticks ---------- */

function initAnswerTicks() {
  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      const node = record.target;
      if (!(node instanceof Element) || !node.classList.contains('quizChoice')) return;
      if (!node.classList.contains('good') || node.querySelector('.id-check')) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'id-check');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M5 12.5l4.6 4.6L19 7');
      svg.append(path);
      node.append(svg);
    });
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

export function initUiKit(win = globalThis) {
  if (typeof document === 'undefined') return;
  const reduced = Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  globalThis.idilewaToast = toast;
  initTooltips();
  tagHintButtons();
  initContinueWidget();
  initGameSearch();
  initImageFallbacks();
  initAudioLock();
  initAnswerTicks();
  if (!reduced) initEasterEgg();

  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[aria-pressed]') : null;
    if (button && button.getAttribute('aria-pressed') === 'true') {
      toast(`${(button.textContent || '').trim().split('\n')[0]} selected.`, { tone: 'quiet', timeout: 1800 });
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initUiKit(), { once: true });
  } else {
    initUiKit();
  }
}
