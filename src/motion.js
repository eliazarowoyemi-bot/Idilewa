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

/** Wire every declarative hook in one pass. Safe to call more than once. */
export function initMotion(root = globalThis.document) {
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
}
