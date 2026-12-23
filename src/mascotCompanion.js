/**
 * Idilewa Phase 1 — MascotCompanion (Vanilla JS + Custom Element)
 *
 * Culturally rooted leaf-crown sunbird companion inspired by Idilewa's
 * sprout mark. Uses ONLY inherited CSS custom properties (zero hardcoded
 * hex/rgb/hsl/named colors) and GPU-accelerated transform/opacity states:
 *   - 'flyIn'
 *   - 'idle'
 *   - 'celebrate'
 *   - 'encourage'
 */

import { V5_ASSETS } from './v5Assets.js';

const VALID_STATES = new Set(['flyIn', 'idle', 'celebrate', 'encourage']);

function escapeAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

export function normalizeMascotState(state) {
  return VALID_STATES.has(state) ? state : 'idle';
}

export function createMascotSvg(label = 'Ìdíléwa companion mascot') {
  return `<svg class="p1-mascot__svg" viewBox="0 0 120 120" fill="none" role="img" aria-label="${escapeAttr(label)}">
    <ellipse cx="60" cy="108" rx="30" ry="6" fill="var(--p1-scrim)" />
    <g class="p1-mascot__sprout">
      <path d="M60 28V16" stroke="var(--p1-primary-deep)" stroke-width="4" stroke-linecap="round" />
      <path d="M60 21C51 21 46 14 46 7C54 7 60 13 60 21Z" fill="var(--p1-mascot-leaf)" />
      <path d="M60 17C60 10 66 4 74 4C74 12 68 17 60 17Z" fill="var(--p1-primary-bright)" />
    </g>
    <g class="p1-mascot__wing-l">
      <path d="M29 66C15 62 11 49 18 42C24 46 31 53 34 62Z" fill="var(--p1-mascot-wing)" />
      <path d="M27 72C16 74 13 84 20 88C26 85 32 79 34 73Z" fill="var(--p1-mascot-body-shade)" />
    </g>
    <g class="p1-mascot__wing-r">
      <path d="M91 66C105 62 109 49 102 42C96 46 89 53 86 62Z" fill="var(--p1-mascot-wing)" />
      <path d="M93 72C104 74 107 84 100 88C94 85 88 79 86 73Z" fill="var(--p1-mascot-body-shade)" />
    </g>
    <path d="M60 26C38 26 24 42 24 64C24 86 38 102 60 102C82 102 96 86 96 64C96 42 82 26 60 26Z" fill="var(--p1-mascot-body)" />
    <path d="M60 54C44 54 34 65 34 79C34 92 45 99 60 99C75 99 86 92 86 79C86 65 76 54 60 54Z" fill="var(--p1-mascot-belly)" />
    <path d="M47 36C41 36 37 40 36 45" stroke="var(--p1-mascot-glint)" stroke-width="3.5" stroke-linecap="round" opacity="0.45" />
    <ellipse cx="44" cy="54" rx="7.5" ry="8.5" fill="var(--p1-mascot-glint)" />
    <ellipse cx="76" cy="54" rx="7.5" ry="8.5" fill="var(--p1-mascot-glint)" />
    <circle cx="45.5" cy="54.5" r="4.5" fill="var(--p1-mascot-eye)" />
    <circle cx="74.5" cy="54.5" r="4.5" fill="var(--p1-mascot-eye)" />
    <circle cx="47" cy="52.8" r="1.6" fill="var(--p1-mascot-glint)" />
    <circle cx="76" cy="52.8" r="1.6" fill="var(--p1-mascot-glint)" />
    <ellipse cx="36" cy="64" rx="5.5" ry="3.2" fill="var(--p1-mascot-cheek)" />
    <ellipse cx="84" cy="64" rx="5.5" ry="3.2" fill="var(--p1-mascot-cheek)" />
    <path d="M53 62L60 72L67 62C63 60 57 60 53 62Z" fill="var(--p1-mascot-beak)" />
    <path d="M49 99C46 99 44 102 44 105H54C54 102 52 99 49 99Z" fill="var(--p1-mascot-beak)" />
    <path d="M71 99C68 99 66 102 66 105H76C76 102 74 99 71 99Z" fill="var(--p1-mascot-beak)" />
  </svg>`;
}

export function createLanguageEmblemSvg(code = 'yo') {
  const normalized = String(code || 'yo').toLowerCase();
  if (normalized === 'ig') {
    return `<svg viewBox="0 0 36 24" width="28" height="19" aria-hidden="true" class="p1-flag-svg">
      <rect width="36" height="24" rx="5" fill="var(--p1-flag-ig-a)" />
      <rect x="0" y="8" width="36" height="8" fill="var(--p1-flag-ig-b)" />
      <rect x="0" y="16" width="36" height="8" rx="4" fill="var(--p1-flag-ig-c)" />
      <circle cx="18" cy="12" r="3" fill="var(--p1-surface)" />
    </svg>`;
  }
  if (normalized === 'ha') {
    return `<svg viewBox="0 0 36 24" width="28" height="19" aria-hidden="true" class="p1-flag-svg">
      <rect width="36" height="24" rx="5" fill="var(--p1-flag-ha-a)" />
      <path d="M18 4L25 12L18 20L11 12Z" fill="var(--p1-flag-ha-b)" />
      <path d="M18 8L22 12L18 16L14 12Z" fill="var(--p1-accent-warm)" />
    </svg>`;
  }
  if (normalized === 'sw') {
    return `<svg viewBox="0 0 36 24" width="28" height="19" aria-hidden="true" class="p1-flag-svg">
      <rect width="36" height="24" rx="5" fill="var(--p1-flag-sw-a)" />
      <path d="M0 18L36 0V6L0 24Z" fill="var(--p1-flag-sw-c)" />
      <path d="M0 20L36 2V4L0 22Z" fill="var(--p1-flag-sw-b)" />
      <circle cx="10" cy="8" r="3" fill="var(--p1-flag-sw-b)" />
    </svg>`;
  }
  // Default: Yoruba
  return `<svg viewBox="0 0 36 24" width="28" height="19" aria-hidden="true" class="p1-flag-svg">
    <rect width="36" height="24" rx="5" fill="var(--p1-flag-yo-a)" />
    <rect x="12" y="0" width="12" height="24" fill="var(--p1-flag-yo-b)" />
    <path d="M18 6L21 12L18 18L15 12Z" fill="var(--p1-accent-warm)" />
  </svg>`;
}

export function createMascotMarkup({
  state = 'idle',
  message = '',
  size = 'md',
  layout = 'row',
  id = '',
  label = 'Ìdíléwa companion mascot',
} = {}) {
  const safeState = normalizeMascotState(state);
  const sizeClass = size === 'sm' ? 'p1-mascot--sm' : size === 'lg' ? 'p1-mascot--lg' : 'p1-mascot--md';
  const layoutClass = layout === 'stack' ? ' p1-mascot--stack' : '';
  const idAttr = id ? ` id="${escapeAttr(id)}"` : '';
  const bubble = message
    ? `<div class="p1-mascot__bubble" role="status" aria-live="polite">${escapeAttr(message)}</div>`
    : '';
  return `<div${idAttr} class="p1-mascot ${sizeClass}${layoutClass}" data-mascot data-state="${safeState}">
    <div class="p1-mascot__actor">${createMascotSvg(label)}</div>
    ${bubble}
  </div>`;
}

export function setMascotState(element, nextState, nextMessage = undefined) {
  if (!(element instanceof Element)) return;
  const target = element.matches('[data-mascot]') ? element : element.querySelector('[data-mascot]');
  if (!target) return;
  const safeState = normalizeMascotState(nextState);
  // Retrigger keyframe cleanly when transitioning to the same burst state
  target.setAttribute('data-state', 'idle');
  void target.offsetWidth;
  target.setAttribute('data-state', safeState);
  if (typeof nextMessage === 'string') {
    const bubble = target.querySelector('.p1-mascot__bubble');
    if (bubble) bubble.textContent = nextMessage;
  }
}

export function defineMascotElement() {
  if (typeof window === 'undefined' || !('customElements' in window)) return;
  if (window.customElements.get('mascot-companion')) return;

  class MascotCompanionElement extends window.HTMLElement {
    static get observedAttributes() {
      return ['state', 'message', 'size', 'layout', 'label'];
    }

    connectedCallback() {
      this.render();
    }

    attributeChangedCallback() {
      if (this.isConnected) this.render();
    }

    render() {
      this.innerHTML = createMascotMarkup({
        state: this.getAttribute('state') || 'idle',
        message: this.getAttribute('message') || '',
        size: this.getAttribute('size') || 'md',
        layout: this.getAttribute('layout') || 'row',
        label: this.getAttribute('label') || 'Ìdíléwa companion mascot',
      });
    }
  }

  window.customElements.define('mascot-companion', MascotCompanionElement);
}

defineMascotElement();

const VALID_ANIM_STATES = new Set(['idle', 'walk', 'jump', 'celebrate', 'encourage']);
const DEFAULT_MASCOT_SRC = V5_ASSETS.journey.sm;

export function normalizeAnimatedMascotState(state) {
  return VALID_ANIM_STATES.has(state) ? state : 'idle';
}

export function createAnimatedMascotMarkup({
  state = 'idle',
  size = 'md',
  layout = 'row',
  message = '',
  src = DEFAULT_MASCOT_SRC,
  id = '',
  label = 'Ìdíléwa animated companion',
  variant = 'portrait',
} = {}) {
  const safeState = normalizeAnimatedMascotState(state);
  const sizeClass = size === 'sm' ? 'p1-anim-mascot--sm' : size === 'lg' ? 'p1-anim-mascot--lg' : 'p1-anim-mascot--md';
  const layoutClass = layout === 'stack' ? ' p1-anim-mascot--stack' : '';
  const stageClass = variant === 'portrait' ? ' p1-anim-mascot__stage--portrait' : '';
  const idAttr = id ? ` id="${escapeAttr(id)}"` : '';
  const bubble = message
    ? `<div class="p1-mascot__bubble" role="status" aria-live="polite">${escapeAttr(message)}</div>`
    : '';
  return `<div${idAttr} class="p1-anim-mascot ${sizeClass}${layoutClass}" data-animated-mascot data-state="${safeState}">
    <div class="p1-anim-mascot__stage${stageClass}">
      <img class="p1-anim-mascot__img" src="${escapeAttr(src)}" alt="${escapeAttr(label)}" loading="lazy" decoding="async" draggable="false" />
      <span class="p1-anim-mascot__blink" aria-hidden="true"></span>
      <span class="p1-anim-mascot__confetti" aria-hidden="true">
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--1"></span>
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--2"></span>
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--3"></span>
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--4"></span>
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--5"></span>
        <span class="p1-anim-mascot__piece p1-anim-mascot__piece--6"></span>
      </span>
    </div>
    ${bubble}
  </div>`;
}

export function setAnimatedMascotState(element, nextState, nextMessage = undefined) {
  if (!(element instanceof Element)) return;
  const target = element.matches('[data-animated-mascot]') ? element : element.querySelector('[data-animated-mascot]');
  if (!target) return;
  const safeState = normalizeAnimatedMascotState(nextState);
  target.setAttribute('data-state', 'idle');
  void target.offsetWidth;
  target.setAttribute('data-state', safeState);
  if (typeof nextMessage === 'string') {
    const bubble = target.querySelector('.p1-mascot__bubble');
    if (bubble) bubble.textContent = nextMessage;
  }
}

export function defineAnimatedMascotElement() {
  if (typeof window === 'undefined' || !('customElements' in window)) return;
  if (window.customElements.get('animated-mascot')) return;

  class AnimatedMascotElement extends window.HTMLElement {
    static get observedAttributes() {
      return ['state', 'message', 'size', 'layout', 'src', 'label'];
    }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { if (this.isConnected) this.render(); }
    render() {
      this.innerHTML = createAnimatedMascotMarkup({
        state: this.getAttribute('state') || 'idle',
        message: this.getAttribute('message') || '',
        size: this.getAttribute('size') || 'md',
        layout: this.getAttribute('layout') || 'row',
        src: this.getAttribute('src') || DEFAULT_MASCOT_SRC,
        label: this.getAttribute('label') || 'Ìdíléwa animated companion',
      });
    }
  }
  window.customElements.define('animated-mascot', AnimatedMascotElement);
}

defineAnimatedMascotElement();
