/*
 * Intentional motion: scroll-linked reveals, the academy pathway that lights up
 * as a learner walks it, bounded parallax, ambient emblem loops and a small
 * celebration burst. Everything writes transform/opacity/stroke only.
 */

const EASE_STEP_MS = 55;
const PARALLAX_MAX = 16;

export function prefersReducedMotion(win = globalThis) {
  return Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export function staggerDelay(index, step = EASE_STEP_MS) {
  return Math.min(index, 12) * step;
}

/** How far a pathway has been walked, 0..1, given the viewport line position. */
export function pathProgress(lineY, top, bottom) {
  if (!Number.isFinite(lineY) || bottom <= top) return 0;
  return Math.min(1, Math.max(0, (lineY - top) / (bottom - top)));
}

/** Bounded parallax offset, so an illustration can never slide over its copy. */
export function parallaxOffset(elementCenterY, viewportCenterY, max = PARALLAX_MAX) {
  const distance = elementCenterY - viewportCenterY;
  return Math.min(max, Math.max(-max, distance * -0.06));
}

export function confettiPieces(count = 14, seed = Math.random) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 + seed() * 0.5;
    const power = 60 + seed() * 70;
    return {
      x: Math.cos(angle) * power,
      y: Math.sin(angle) * power - 30,
      rotation: seed() * 360,
      hue: ['#1b4332', '#b08968', '#f2c14e', '#78c091'][index % 4],
      delay: Math.round(seed() * 60),
    };
  });
}

function revealTargets() {
  const groups = [
    [...document.querySelectorAll('#main .sectionTitle, #main .academy-eyebrow, #main .testEyebrow')],
    [...document.querySelectorAll('#main .journeyHero, #main .homeBlock, #homeLanguages')],
  ];
  const containers = [...document.querySelectorAll('#main .grid, #main .academy-vocab, #main .idFootValues')];
  return { singles: groups.flat(), containers };
}

function initReveal() {
  const { singles, containers } = revealTargets();
  const observe = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      observe.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });

  document.documentElement.classList.add('id-motion');
  singles.forEach((element) => {
    element.setAttribute('data-motion-reveal', '');
    // Never hide a heading that is already on screen waiting for an observer.
    if (element.getBoundingClientRect().top < window.innerHeight * 0.92) element.classList.add('is-in');
    else observe.observe(element);
  });

  containers.forEach((container) => {
    [...container.children].forEach((child, index) => {
      child.setAttribute('data-motion-reveal', '');
      child.style.setProperty('--reveal-delay', `${staggerDelay(index)}ms`);
      if (child.getBoundingClientRect().top < window.innerHeight * 0.92) child.classList.add('is-in');
      else observe.observe(child);
    });
  });

  // Nothing may stay hidden because an observer missed it: anything already on
  // screen reveals itself after a beat, and the rest follows shortly after.
  const rescue = (all) => {
    document.querySelectorAll('[data-motion-reveal]:not(.is-in)').forEach((element) => {
      if (all || element.getBoundingClientRect().top < window.innerHeight) element.classList.add('is-in');
    });
  };
  setTimeout(() => rescue(false), 1200);
  setTimeout(() => rescue(true), 4000);
}

function buildPath(nodes) {
  const points = nodes.map((node) => ({ x: node.offsetLeft + node.offsetWidth / 2, y: node.offsetTop + node.offsetHeight / 2 }));
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const midY = (previous.y + point.y) / 2;
    d += ` C ${previous.x} ${midY}, ${point.x} ${midY}, ${point.x} ${point.y}`;
  }
  return d;
}

function initPathway() {
  const track = document.querySelector('#main .steps');
  if (!track) return;

  let frame = 0;

  const paint = () => {
    const nodes = [...track.querySelectorAll('.step')];
    if (nodes.length < 2 || !track.offsetWidth) return;
    const trackRect = track.getBoundingClientRect();
    const fill = track.querySelector('.id-path__fill');
    if (fill) {
      const progress = pathProgress(window.innerHeight * 0.62, trackRect.top, trackRect.bottom);
      fill.style.strokeDashoffset = String(1 - progress);
    }
    nodes.forEach((node) => {
      const rect = node.getBoundingClientRect();
      node.classList.toggle('is-lit', rect.top + rect.height / 2 < window.innerHeight * 0.62);
    });
  };

  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      paint();
    });
  };

  const build = () => {
    const nodes = [...track.querySelectorAll('.step')];
    if (nodes.length < 2 || track.dataset.idPath === 'ready' || !track.offsetWidth) return false;
    track.dataset.idPath = 'ready';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'id-path');
    svg.setAttribute('aria-hidden', 'true');
    const rail = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const fill = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    rail.setAttribute('class', 'id-path__rail');
    fill.setAttribute('class', 'id-path__fill');
    svg.append(rail, fill);
    track.prepend(svg);

    const draw = () => {
      if (!track.offsetWidth) return;
      const d = buildPath(nodes);
      svg.setAttribute('viewBox', `0 0 ${track.offsetWidth} ${track.offsetHeight}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      [rail, fill].forEach((path) => {
        path.setAttribute('d', d);
        path.setAttribute('pathLength', '1');
      });
    };
    draw();

    const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    check.setAttribute('class', 'id-check');
    check.setAttribute('viewBox', '0 0 24 24');
    check.setAttribute('aria-hidden', 'true');
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tick.setAttribute('d', 'M5 12.5l4.6 4.6L19 7');
    check.append(tick);
    nodes.forEach((node) => {
      node.addEventListener('click', () => {
        if (!node.querySelector('.id-check')) node.append(check.cloneNode(true));
        celebrateAt(node.getBoundingClientRect());
      });
    });

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', () => {
      draw();
      schedule();
    });
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        draw();
        schedule();
      }).observe(track);
    }
    paint();
    return true;
  };

  // The 20 stages are rendered by the academy view, so wait for them.
  if (!build()) {
    const observer = new MutationObserver(() => {
      if (build()) observer.disconnect();
    });
    observer.observe(track, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, { passive: true });
  }
}

function initParallax() {
  const layers = [...document.querySelectorAll('#main .heroIllustration, #main .journeyKids')];
  if (!layers.length) return;
  let frame = 0;
  const paint = () => {
    frame = 0;
    const center = window.innerHeight / 2;
    layers.forEach((layer) => {
      const rect = layer.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      layer.style.setProperty('--parallax', `${parallaxOffset(rect.top + rect.height / 2, center).toFixed(2)}px`);
    });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  paint();
}

function initAmbient() {
  const ORBIT = ['🪐', '🌍', '🌕'];
  const BUBBLE = ['🧪', '🧫', '⚗️'];
  const WAVE = ['🔊', '🎙', '🎤', '🔈'];
  document.querySelectorAll('#main .emoji, #main .stepIcon, #main .card .emoji').forEach((mark) => {
    const text = mark.textContent || '';
    if (ORBIT.some((glyph) => text.includes(glyph))) mark.setAttribute('data-ambient', 'orbit');
    else if (BUBBLE.some((glyph) => text.includes(glyph))) mark.setAttribute('data-ambient', 'bubble');
    else if (WAVE.some((glyph) => text.includes(glyph))) mark.setAttribute('data-ambient', 'wave');
  });
  const emblem = document.querySelector('.idFootBrand span');
  if (emblem) emblem.setAttribute('data-ambient', 'sway');
}

function celebrateAt(rect) {
  const burst = document.createElement('div');
  burst.className = 'id-burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  confettiPieces().forEach((piece) => {
    const dot = document.createElement('i');
    dot.style.setProperty('--x', `${piece.x}px`);
    dot.style.setProperty('--y', `${piece.y}px`);
    dot.style.setProperty('--r', `${piece.rotation}deg`);
    dot.style.setProperty('--hue', piece.hue);
    dot.style.animationDelay = `${piece.delay}ms`;
    burst.append(dot);
  });
  document.body.append(burst);
  setTimeout(() => burst.remove(), 1100);
}

function initCelebration() {
  document.addEventListener('idilewa:reward', (event) => {
    const target = event.target instanceof Element ? event.target : document.body;
    celebrateAt(target.getBoundingClientRect());
  });
  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      const element = record.target;
      if (!(element instanceof Element)) return;
      if (element.matches('.quizChoice.good, .step.is-done, .celebration')) {
        celebrateAt(element.getBoundingClientRect());
      }
    });
  });
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

export function initIntentionalMotion(win = globalThis) {
  if (typeof document === 'undefined' || prefersReducedMotion(win)) return;
  initReveal();
  initPathway();
  initParallax();
  initAmbient();
  initCelebration();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initIntentionalMotion(), { once: true });
  } else {
    initIntentionalMotion();
  }
}
