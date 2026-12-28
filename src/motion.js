/**
 * Idilewa motion layer — zero dependencies, GPU-composited only.
 *
 * Every animation writes `transform` or `opacity`. Nothing here animates
 * width, height, top, left, box-shadow or filter, because those force layout
 * or paint and drop frames on mid-range phones.
 *
 * All entry points are interruptible: starting a new animation on the same
 * element cancels the previous one instead of queueing behind it.
 */

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export const SPRINGS = {
  tactile: { k: 420, c: 28 },
  snappy: { k: 320, c: 32 },
  gentle: { k: 180, c: 26 },
  bouncy: { k: 260, c: 18 },
};

/**
 * The twenty principles the atlas implements. Keeping the list in code makes
 * it testable, and stops a future effect from being added without a principle.
 */
export const MOTION_PRINCIPLES = Object.freeze([
  'timing-slow-in-slow-out',
  'doherty-threshold',
  'squash-and-stretch',
  'follow-through',
  'anticipation',
  'origin-awareness',
  'staging',
  'von-restorff',
  'fitts-law',
  'hicks-law',
  'secondary-action',
  'arcs-and-solid-drawing',
  'staggering',
  'rubber-banding',
  'interruptible-motion',
  'peak-end',
  'exaggeration',
  'overlap',
  'appeal',
  'pose-to-pose',
]);

export const MOTION_DURATIONS = Object.freeze({
  tap: 120,
  control: 160,
  card: 220,
  view: 380,
  reveal: 520,
});

export const PAGE_PROFILES = Object.freeze({
  home: ['home-v2', 'home-block', 'testimonials'],
  academy: ['academy', 'academy-intro', 'academy-vocab'],
  pricing: ['pricing-v2', 'pv-plans', 'pv-plan'],
  tutors: ['tutor-grid', 'tutor-card'],
  heritage: ['heritage-library-page', 'heritage-stage-nav'],
  faq: ['faq-page', 'faq-categories'],
  dashboard: ['app-shell', 'profile-columns'],
  games: ['game-view-pane', 'game-stage'],
  code: ['labPanel', 'labShell'],
  auth: ['auth', 'auth-card'],
});

export function prefersReducedMotion(win = globalThis) {
  return Boolean(win?.matchMedia?.(REDUCED_MOTION_QUERY)?.matches);
}

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const easeOutCubic = (t) => 1 - (1 - t) ** 3;

/** One step of a damped spring. Pure, so tests can drive it directly. */
export function stepSpring(state, target, dt, { k, c }) {
  const force = -k * (state.value - target) - c * state.velocity;
  const velocity = state.velocity + force * dt;
  return { value: state.value + velocity * dt, velocity };
}

/** Stagger offsets in ms, used by both CSS custom properties and JS. */
export const staggerDelays = (count, step = 55) => Array.from({ length: count }, (_, i) => i * step);

const running = new WeakMap();

function cancel(el) {
  const token = running.get(el);
  if (token) token.cancelled = true;
  running.delete(el);
}

function raf(callback) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  return setTimeout(() => callback(Date.now()), 16);
}

function writeTransform(el, prop, value) {
  if (prop === 'opacity') {
    el.style.opacity = String(value);
    return;
  }
  if (prop === 'scale') {
    el.style.transform = `scale(${value.toFixed(4)})`;
    return;
  }
  if (prop === 'y') {
    el.style.transform = `translate3d(0, ${value.toFixed(2)}px, 0)`;
    return;
  }
  el.style.transform = value;
}

/**
 * Animate one numeric property with spring physics.
 * Returns a promise that resolves when the element settles or is cancelled.
 */
export function spring(el, { from, to = 1, prop = 'scale', spring: name = 'snappy', done } = {}) {
  if (!el) return Promise.resolve();
  const config = SPRINGS[name] || SPRINGS.snappy;
  const start = Number.isFinite(from) ? from : (prop === 'opacity' ? Number(el.style.opacity || 1) : 1);

  if (prefersReducedMotion()) {
    writeTransform(el, prop, to);
    done?.();
    return Promise.resolve();
  }

  cancel(el);
  const token = { cancelled: false };
  running.set(el, token);

  let state = { value: start, velocity: 0 };
  let last = performance.now();

  return new Promise((resolve) => {
    const tick = (now) => {
      if (token.cancelled) { resolve(); return; }
      const dt = clamp((now - last) / 1000, 0.001, 1 / 30);
      last = now;
      state = stepSpring(state, to, dt, config);
      writeTransform(el, prop, state.value);
      const settled = Math.abs(state.value - to) < 0.001 && Math.abs(state.velocity) < 0.01;
      if (settled) {
        writeTransform(el, prop, to);
        running.delete(el);
        done?.();
        resolve();
        return;
      }
      raf(tick);
    };
    raf(tick);
  });
}

/** Tactile press: scale down on pointer down, spring back on release. */
export function press(el, { scale = 0.97, spring: name = 'tactile' } = {}) {
  if (!el || el.dataset.motionPress === 'bound') return el;
  el.dataset.motionPress = 'bound';
  const down = () => {
    el.classList.add('is-pressed');
    void spring(el, { from: 1, to: scale, spring: name });
  };
  const up = () => {
    el.classList.remove('is-pressed');
    void spring(el, { from: scale, to: 1, spring: name });
  };
  el.addEventListener('pointerdown', down, { passive: true });
  el.addEventListener('pointerup', up, { passive: true });
  el.addEventListener('pointercancel', up, { passive: true });
  el.addEventListener('pointerleave', up, { passive: true });
  return el;
}

/**
 * Assign --i so the CSS stagger in design-system.css can play.
 * Once the entrance finishes the animation is dropped, so hover and gesture
 * transforms on the same elements are never blocked by a filled animation.
 */
export function stagger(els, step = 55, { settle = true } = {}) {
  const list = Array.from(els || []);
  const reduced = prefersReducedMotion();
  list.forEach((el, i) => el.style.setProperty('--i', String(reduced ? 0 : i)));
  if (reduced) {
    list.forEach((el) => { el.style.opacity = '1'; el.style.transform = 'none'; });
    return list;
  }
  if (settle && list.length) {
    const host = list[0].parentElement;
    const release = () => {
      list.forEach((el) => { el.style.removeProperty('--i'); el.style.opacity = ''; el.style.transform = ''; });
      host?.removeAttribute('data-stagger');
      host?.classList.add('is-settled');
    };
    list[list.length - 1].addEventListener('animationend', release, { once: true });
    setTimeout(release, list.length * step + 600);
  }
  return list;
}

/** Animated number, tabular-friendly, no layout shift (fixed digit width). */
export function countUp(el, to, { from = 0, duration = 900, format = (n) => String(Math.round(n)) } = {}) {
  if (!el) return Promise.resolve();
  if (prefersReducedMotion()) {
    el.textContent = format(to);
    return Promise.resolve();
  }
  const start = performance.now();
  return new Promise((resolve) => {
    const tick = (now) => {
      const t = clamp((now - start) / duration, 0, 1);
      el.textContent = format(from + (to - from) * easeOutCubic(t));
      if (t < 1) raf(tick);
      else { el.textContent = format(to); resolve(); }
    };
    raf(tick);
  });
}

/** Pointer tilt for cards. Cheap: one transform write per frame, no reflow. */
export function tilt(el, { max = 6 } = {}) {
  if (!el || prefersReducedMotion()) return el;
  const move = (event) => {
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg)`;
  };
  const reset = () => { el.style.transform = ''; };
  el.addEventListener('pointermove', move, { passive: true });
  el.addEventListener('pointerleave', reset, { passive: true });
  return el;
}

/**
 * Bottom sheet: 1:1 finger tracking, velocity-aware dismiss, interruptible.
 */
export function dragSheet(el, { onDismiss, threshold = 0.35, velocityLimit = 0.6 } = {}) {
  if (!el) return el;
  let startY = 0;
  let currentY = 0;
  let startTime = 0;
  let dragging = false;

  const down = (event) => {
    if (event.button !== undefined && event.button > 0) return;
    cancel(el);
    dragging = true;
    startY = event.clientY;
    currentY = 0;
    startTime = performance.now();
    el.style.transition = 'none';
    el.setPointerCapture?.(event.pointerId);
  };
  const move = (event) => {
    if (!dragging) return;
    currentY = Math.max(0, event.clientY - startY);
    el.style.transform = `translate3d(0, ${currentY.toFixed(2)}px, 0)`;
  };
  const up = () => {
    if (!dragging) return;
    dragging = false;
    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = currentY / elapsed;
    const height = el.offsetHeight || 1;
    if (currentY > height * threshold || velocity > velocityLimit) {
      onDismiss?.();
      void spring(el, { from: currentY, to: height, prop: 'y', spring: 'snappy' });
    } else {
      void spring(el, { from: currentY, to: 0, prop: 'y', spring: 'tactile' });
    }
  };

  el.addEventListener('pointerdown', down, { passive: true });
  el.addEventListener('pointermove', move, { passive: true });
  el.addEventListener('pointerup', up, { passive: true });
  el.addEventListener('pointercancel', up, { passive: true });
  return el;
}

/** Pull to refresh: drag down from the top, release past the threshold. */
export function pullToRefresh(el, handler, { threshold = 72 } = {}) {
  if (!el || prefersReducedMotion()) return el;
  let startY = null;
  let distance = 0;

  const down = (event) => {
    if (window.scrollY > 0) return;
    startY = event.clientY;
    distance = 0;
  };
  const move = (event) => {
    if (startY === null) return;
    distance = Math.max(0, event.clientY - startY);
    if (distance > 0) el.style.transform = `translate3d(0, ${Math.min(distance * 0.5, 96).toFixed(2)}px, 0)`;
  };
  const up = async () => {
    if (startY === null) return;
    const fired = distance > threshold;
    startY = null;
    await spring(el, { from: Math.min(distance * 0.5, 96), to: 0, prop: 'y', spring: 'gentle' });
    if (fired) handler?.();
  };

  el.addEventListener('touchstart', down, { passive: true });
  el.addEventListener('touchmove', move, { passive: true });
  el.addEventListener('touchend', up, { passive: true });
  return el;
}

function pageName(locationLike = globalThis.location) {
  const path = String(locationLike?.pathname || '/').split('/').pop().replace(/\.html?$/i, '');
  if (!path || path === 'index') return 'home';
  if (path === 'parents' || path === 'educator-portal' || path === 'tutor-workspace' || path === 'learner-portal') return 'dashboard';
  if (path === 'voice_lessons' || path === 'voices' || path === 'languages' || path === 'course' || path === 'lesson') return 'academy';
  if (path === 'mathematics-champions' || path === 'kids' || path === 'development-center') return 'games';
  if (path === 'heritage-library' || path === 'oral_genre' || path === 'oriki' || path === 'owe') return 'heritage';
  if (path === 'login' || path === 'signup' || path === 'tutor-login' || path === 'tutor-signup' || path === 'learner-login') return 'auth';
  return path;
}

/** Set the page profile without touching a page's own class names. */
export function motionPageName(locationLike = globalThis.location) {
  return pageName(locationLike);
}

/** Advance the fixed scroll rail. Also works where animation-timeline is absent. */
export function bindScrollProgress(doc = globalThis.document) {
  if (!doc?.documentElement) return null;
  let bar = doc.querySelector('.id-motion-progress');
  if (!bar) {
    bar = doc.createElement('div');
    bar.className = 'id-motion-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.append(doc.createElement('span'));
    doc.body?.append(bar);
  }
  let frame = 0;
  const paint = () => {
    frame = 0;
    const max = Math.max(1, doc.documentElement.scrollHeight - (doc.defaultView?.innerHeight || 0));
    const value = Math.min(1, Math.max(0, (doc.defaultView?.scrollY || 0) / max));
    doc.documentElement.style.setProperty('--motion-scroll', value.toFixed(4));
  };
  const onScroll = () => {
    if (frame) return;
    frame = raf(paint);
  };
  paint();
  doc.defaultView?.addEventListener('scroll', onScroll, { passive: true });
  doc.defaultView?.addEventListener('resize', onScroll, { passive: true });
  return bar;
}

/** Bind a visible press, then an interruptible elastic release. */
export function bindPressAtlas(root = globalThis.document) {
  if (!root?.querySelectorAll) return;
  const selector = 'button, .btn, [role="button"], .pv-cta, .mk-btn, .sakuga-button, sakuga-button, .testNav, .testPause';
  root.querySelectorAll(selector).forEach((el) => {
    if (el.dataset.motionPressAtlas === 'bound') return;
    el.dataset.motionPressAtlas = 'bound';
    const down = () => {
      el.classList.add('is-motion-pressing');
      el.classList.remove('is-motion-releasing');
    };
    const up = () => {
      el.classList.remove('is-motion-pressing');
      el.classList.add('is-motion-releasing');
      const clear = () => el.classList.remove('is-motion-releasing');
      el.addEventListener('animationend', clear, { once: true });
      setTimeout(clear, 420);
    };
    el.addEventListener('pointerdown', down, { passive: true });
    el.addEventListener('pointerup', up, { passive: true });
    el.addEventListener('pointercancel', up, { passive: true });
    el.addEventListener('pointerleave', up, { passive: true });
  });
}

/** Reveal sections and stagger their children without hiding anything for long. */
export function bindRevealAtlas(doc = globalThis.document) {
  if (!doc?.querySelectorAll || !('IntersectionObserver' in (doc.defaultView || globalThis))) return;
  if (doc.documentElement.dataset.motionReveal === 'ready') return;
  doc.documentElement.dataset.motionReveal = 'ready';

  const singles = [
    ...doc.querySelectorAll('#main > section, main > section, .home-block, .pv-hero, .about-section, .faq-hero, .heritage-library-section, .journeyHero'),
  ];
  const containers = [
    ...doc.querySelectorAll('#tutor-grid, .pv-plans, .academy-vocab, .profile-columns, .idFootValues, .heritage-entry-grid, .heritage-collection-grid, .faq-questions'),
  ];

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-motion-in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });

  const arm = (el, index, stagger) => {
    if (!el || el.closest('.id-splash, .why-splash')) return;
    if (el.dataset.motionAtlas === 'stagger') return;
    const rect = el.getBoundingClientRect();
    const active = rect.top < (doc.defaultView?.innerHeight || 0) * 0.92;
    el.dataset.motionAtlas = stagger ? 'stagger' : 'reveal';
    el.style.setProperty('--motion-index', String(index));
    if (active) el.classList.add('is-motion-in');
    else observer.observe(el);
  };

  singles.forEach((el, index) => arm(el, index, false));
  containers.forEach((container, index) => {
    arm(container, index, true);
    [...container.children].forEach((child, childIndex) => child.style.setProperty('--motion-index', String(childIndex)));
  });

  const rescue = (all) => {
    doc.querySelectorAll('[data-motion-atlas]:not(.is-motion-in)').forEach((el) => {
      if (all || el.getBoundingClientRect().top < (doc.defaultView?.innerHeight || 0)) el.classList.add('is-motion-in');
    });
  };
  setTimeout(() => rescue(false), 1200);
  setTimeout(() => rescue(true), 4000);
}

/** Read the trigger rect and give a dialog its origin and anticipation direction. */
export function bindModalOrigin(doc = globalThis.document) {
  if (!doc?.addEventListener) return;
  let lastTrigger = null;
  doc.addEventListener('click', (event) => {
    const trigger = event.target?.closest?.('[data-dialog-trigger], [aria-haspopup="dialog"], [aria-controls]');
    if (trigger) lastTrigger = trigger;
  }, { passive: true });

  doc.addEventListener('toggle', (event) => {
    const dialog = event.target;
    if (!dialog || dialog.tagName !== 'DIALOG' || !dialog.open || !lastTrigger) return;
    const triggerRect = lastTrigger.getBoundingClientRect();
    const dialogRect = dialog.getBoundingClientRect();
    if (!dialogRect.width || !dialogRect.height) return;
    const centerX = triggerRect.left + triggerRect.width / 2;
    const centerY = triggerRect.top + triggerRect.height / 2;
    dialog.style.setProperty('--motion-origin-x', `${Math.round(((centerX - dialogRect.left) / dialogRect.width) * 100)}%`);
    dialog.style.setProperty('--motion-origin-y', `${Math.round(((centerY - dialogRect.top) / dialogRect.height) * 100)}%`);
    dialog.style.setProperty('--motion-origin-dx', `${Math.round(centerX - (dialogRect.left + dialogRect.width / 2))}px`);
    dialog.style.setProperty('--motion-origin-dy', `${Math.round(centerY - (dialogRect.top + dialogRect.height / 2))}px`);
  }, true);
}

/** Bounded parallax: the layer drifts 16px at most and never touches copy. */
export function bindParallaxAtlas(doc = globalThis.document) {
  if (!doc?.querySelectorAll || !doc.defaultView) return;
  const layers = [...doc.querySelectorAll('[data-motion-parallax], .pv-hero-photo, .home-v2 .art img')];
  if (!layers.length) return;
  let frame = 0;
  const paint = () => {
    frame = 0;
    const viewport = doc.defaultView;
    const center = viewport.innerHeight / 2;
    layers.forEach((layer) => {
      const rect = layer.getBoundingClientRect();
      const distance = rect.top + rect.height / 2 - center;
      const offset = Math.min(16, Math.max(-16, distance * -0.035));
      const zoom = 1 + Math.min(0.06, Math.abs(distance) / Math.max(1, viewport.innerHeight) * 0.06);
      layer.style.setProperty('--motion-parallax', `${offset.toFixed(2)}px`);
      layer.style.setProperty('--motion-zoom', zoom.toFixed(4));
    });
  };
  const schedule = () => {
    if (!frame) frame = raf(paint);
  };
  paint();
  doc.defaultView.addEventListener('scroll', schedule, { passive: true });
  doc.defaultView.addEventListener('resize', schedule, { passive: true });
}

/** Native horizontal tracks: grab and drag, keyboard arrows, no fake transform. */
export function bindTrackAtlas(doc = globalThis.document) {
  if (!doc?.querySelectorAll) return;
  doc.querySelectorAll('[data-motion-track]').forEach((track) => {
    if (track.dataset.motionTrack === 'bound') return;
    track.dataset.motionTrack = 'bound';
    let startX = 0;
    let startLeft = 0;
    let dragging = false;
    const down = (event) => {
      if (event.button !== undefined && event.button > 0) return;
      dragging = true;
      startX = event.clientX;
      startLeft = track.scrollLeft;
      track.classList.add('is-dragging');
      track.setPointerCapture?.(event.pointerId);
    };
    const move = (event) => {
      if (!dragging) return;
      track.scrollLeft = startLeft - (event.clientX - startX);
    };
    const up = () => {
      dragging = false;
      track.classList.remove('is-dragging');
    };
    track.addEventListener('pointerdown', down, { passive: true });
    track.addEventListener('pointermove', move, { passive: true });
    track.addEventListener('pointerup', up, { passive: true });
    track.addEventListener('pointercancel', up, { passive: true });
    track.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      track.scrollBy({ left: event.key === 'ArrowRight' ? track.clientWidth * 0.8 : -track.clientWidth * 0.8, behavior: 'smooth' });
    });
  });
}

/** Hick's law: dim the secondary chrome while an exercise owns the screen. */
export function bindFocusMode(doc = globalThis.document) {
  if (!doc?.querySelectorAll || !('IntersectionObserver' in (doc.defaultView || globalThis))) return;
  const exercises = [...doc.querySelectorAll('.game-view-pane, .labPanel, .academy-tools, .game-stage')];
  if (!exercises.length) return;
  let visible = new Set();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    });
    doc.documentElement.classList.toggle('is-motion-focus', visible.size > 0);
  }, { threshold: 0.55 });
  exercises.forEach((exercise) => observer.observe(exercise));
}

/** Milestone burst. Transform-only, interruptible, and silent when reduced. */
export function celebrate(el, { count = 18 } = {}) {
  if (prefersReducedMotion()) return null;
  const doc = el?.ownerDocument || globalThis.document;
  if (!doc?.body) return null;
  const rect = el.getBoundingClientRect?.() || { left: 0, top: 0, width: 0, height: 0 };
  const burst = doc.createElement('div');
  burst.className = 'id-motion-burst';
  burst.style.setProperty('--motion-x', `${rect.left + rect.width / 2}px`);
  burst.style.setProperty('--motion-y', `${rect.top + rect.height / 2}px`);
  const colors = ['#1b4332', '#2d6a4f', '#b08968', '#f2c14e', '#78c091'];
  for (let index = 0; index < count; index += 1) {
    const piece = doc.createElement('i');
    const angle = (index / count) * Math.PI * 2;
    piece.style.setProperty('--motion-x', `${Math.cos(angle) * (52 + (index % 4) * 12)}px`);
    piece.style.setProperty('--motion-y', `${Math.sin(angle) * (52 + (index % 3) * 14)}px`);
    piece.style.setProperty('--motion-r', `${index * 47}deg`);
    piece.style.setProperty('--motion-hue', colors[index % colors.length]);
    burst.append(piece);
  }
  doc.body.append(burst);
  setTimeout(() => burst.remove(), 1000);
  return burst;
}

/** Wire every declarative hook in one pass. Safe to call more than once. */
export function initMotion(root = globalThis.document, win = globalThis) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('[data-press]').forEach((el) => press(el));
  root.querySelectorAll('[data-stagger]').forEach((el) => stagger(el.children));
  root.querySelectorAll('[data-tilt]').forEach((el) => tilt(el));
  root.querySelectorAll('[data-countup]').forEach((el) => {
    const to = Number(el.dataset.countup);
    if (Number.isFinite(to)) void countUp(el, to);
  });
  root.querySelectorAll('[data-sheet]').forEach((el) => {
    const dismiss = el.dataset.sheetDismiss;
    dragSheet(el, { onDismiss: dismiss ? () => root.querySelector(dismiss)?.remove() : undefined });
  });
  // Decorate only the surfaces that already exist; no page markup is rewritten.
  root.querySelectorAll('#language-chips, .chips').forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 4) el.dataset.motionTrack = '';
  });
  const columns = root.querySelector('.profile-columns');
  if (columns && columns.children.length > 1) columns.dataset.motionSplit = '';
  const homeBlocks = root.querySelectorAll('.home-block');
  if (homeBlocks[1]) homeBlocks[1].dataset.motionScrolly = '';
  bindScrollProgress(root);
  bindPressAtlas(root);
  bindRevealAtlas(root);
  bindModalOrigin(root);
  bindParallaxAtlas(root);
  bindTrackAtlas(root);
  bindFocusMode(root);
  if (win?.addEventListener) {
    win.addEventListener('idilewa:celebrate', (event) => celebrate(event.detail?.target || root.body));
  }
}

let booted = false;

/** Boot once per document, and never when the visitor asks for less motion. */
export function bootstrapMotion(doc = globalThis.document, win = globalThis) {
  if (booted || !doc?.documentElement || prefersReducedMotion(win)) return false;
  booted = true;
  doc.documentElement.classList.add('id-motion');
  doc.documentElement.dataset.motionPage = pageName(win.location);
  initMotion(doc, win);
  const reduce = win.matchMedia?.(REDUCED_MOTION_QUERY);
  reduce?.addEventListener?.('change', (event) => {
    if (!event.matches) return;
    doc.documentElement.classList.remove('id-motion');
    doc.querySelectorAll('[data-motion-atlas]').forEach((el) => el.classList.add('is-motion-in'));
  });
  return true;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapMotion(), { once: true });
  } else {
    bootstrapMotion();
  }
}
