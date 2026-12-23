/*
 * Glass controls: a sliding pill for segmented choices, a frosted diacritic
 * keybar on every language input, spring-button lips, and the small feedback
 * motions that tell a learner an answer landed or did not.
 */

export const DIACRITICS = ['ọ', 'ẹ', 'ṣ', 'à', 'á', 'è', 'é', 'ì', 'í', 'ò', 'ó', 'ù', 'ú', 'ń'];

const ACTION_VERBS = /^(start|run|send|continue|complete|retry|play|create|save|next|submit|explore|begin|try)/i;

const TEXT_INPUTS = 'input[type="text"], input[type="search"], input:not([type]), textarea';

export function insertAtCursor(value, start, end, insert) {
  const text = String(value ?? '');
  const from = Math.max(0, Math.min(start ?? text.length, text.length));
  const to = Math.max(from, Math.min(end ?? from, text.length));
  return `${text.slice(0, from)}${insert}${text.slice(to)}`;
}

export function matchesActionVerb(label) {
  return ACTION_VERBS.test(String(label || '').trim());
}

/** Where a segmented pill sits inside its group, in pixels. */
export function pillBox(button, group) {
  if (!button || !group) return { x: 0, width: 0 };
  return { x: button.offsetLeft, width: button.offsetWidth };
}

function isEligibleInput(input) {
  if (!input || input.disabled || input.readOnly) return false;
  if (input.closest('[data-no-keybar]')) return false;
  // A code or number field has no business offering Yorùbá marks.
  if (input.inputMode === 'numeric' || input.inputMode === 'decimal') return false;
  if (/\d/.test(input.pattern || '')) return false;
  return input.matches(TEXT_INPUTS);
}

function initSegmented() {
  const groups = new Set();
  document.querySelectorAll('[role="tablist"], [data-pill-group]').forEach((group) => groups.add(group));
  document.querySelectorAll('button[aria-pressed]').forEach((button) => {
    const parent = button.parentElement;
    if (parent && parent.querySelectorAll('button[aria-pressed]').length > 1) groups.add(parent);
  });

  groups.forEach((group) => {
    if (group.dataset.pillReady === 'true') return;
    group.dataset.pillReady = 'true';
    group.classList.add('id-segmented');
    const pill = document.createElement('span');
    pill.className = 'id-pill';
    pill.setAttribute('aria-hidden', 'true');
    group.prepend(pill);

    const active = () =>
      group.querySelector('button[aria-pressed="true"], button[aria-selected="true"], .is-active, [aria-current="true"]')
      || group.querySelector('button');

    const place = (animated = true) => {
      const button = active();
      if (!button) return;
      const { x, width } = pillBox(button, group);
      pill.style.transition = animated ? '' : 'none';
      pill.style.transform = `translate3d(${x}px, 0, 0)`;
      pill.style.width = `${width}px`;
      if (!animated) requestAnimationFrame(() => { pill.style.transition = ''; });
    };

    place(false);
    group.addEventListener('click', (event) => {
      if (event.target.closest('button')) requestAnimationFrame(() => place());
    });
    const observer = new MutationObserver(() => place());
    observer.observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'class'] });
    if ('ResizeObserver' in window) new ResizeObserver(() => place(false)).observe(group);
    window.addEventListener('resize', () => place(false), { passive: true });
  });
}

function initActionLips() {
  document.querySelectorAll('Button, Sakuga-Button').forEach((button) => {
    const label = (button.textContent || '').trim();
    if (label && matchesActionVerb(label)) button.setAttribute('data-lip', '');
  });
}

let keybar = null;
let preview = null;
let activeInput = null;

function buildKeybar() {
  const bar = document.createElement('div');
  bar.className = 'id-keybar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'African Diacritic Keys');
  bar.hidden = true;
  DIACRITICS.forEach((glyph) => {
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'id-key';
    key.textContent = glyph;
    key.dataset.glyph = glyph;
    key.setAttribute('aria-label', `Insert ${glyph}`);
    bar.append(key);
  });
  document.body.append(bar);

  const badge = document.createElement('span');
  badge.className = 'id-key-preview';
  badge.setAttribute('aria-hidden', 'true');
  badge.hidden = true;
  document.body.append(badge);

  bar.addEventListener('mousedown', (event) => event.preventDefault());
  bar.addEventListener('click', (event) => {
    const key = event.target.closest('.id-key');
    if (!key || !activeInput) return;
    const { selectionStart, selectionEnd } = activeInput;
    activeInput.value = insertAtCursor(activeInput.value, selectionStart, selectionEnd, key.dataset.glyph);
    const caret = (selectionStart ?? activeInput.value.length) + 1;
    activeInput.setSelectionRange(caret, caret);
    activeInput.dispatchEvent(new Event('input', { bubbles: true }));
    key.classList.add('is-pressed');
    setTimeout(() => key.classList.remove('is-pressed'), 220);
    badge.textContent = key.dataset.glyph;
    const rect = key.getBoundingClientRect();
    badge.style.left = `${rect.left + rect.width / 2}px`;
    badge.style.top = `${rect.top - 8}px`;
    badge.hidden = false;
    badge.classList.remove('is-visible');
    requestAnimationFrame(() => badge.classList.add('is-visible'));
    setTimeout(() => { badge.classList.remove('is-visible'); }, 620);
    activeInput.focus({ preventScroll: true });
  });
  return { bar, badge };
}

/**
 * Where the diacritic bar goes. On phones it docks to the bottom, but it lifts
 * above the field being edited so a bottom-sheet composer is never covered.
 */
export function keybarPlacement({
  rect, barHeight = 56, barWidth = 320, viewportWidth = 0, viewportHeight = 0, mobile = false,
}) {
  if (mobile) {
    const dockTop = viewportHeight - barHeight - 8;
    if (rect.bottom + 8 <= dockTop) return { bottom: null };
    const lift = Math.min(
      Math.max(Math.round(viewportHeight - rect.top + 8), 8),
      Math.max(8, Math.round(viewportHeight - barHeight - 8)),
    );
    return { bottom: lift };
  }
  return {
    bottom: null,
    left: Math.max(12, Math.min(rect.left, viewportWidth - barWidth - 12)),
    top: rect.bottom + 10,
  };
}

function placeKeybar(input) {
  if (!keybar) return;
  keybar.hidden = false;
  keybar.classList.add('is-open');
  const rect = input.getBoundingClientRect();
  const spot = keybarPlacement({
    rect,
    barHeight: keybar.offsetHeight || 56,
    barWidth: keybar.offsetWidth || 320,
    viewportWidth: window.innerWidth || 0,
    viewportHeight: window.visualViewport?.height || window.innerHeight || 0,
    mobile: window.matchMedia('(max-width: 720px)').matches,
  });
  if (spot.bottom !== null) {
    keybar.style.left = '';
    keybar.style.top = '';
    keybar.style.bottom = `${spot.bottom}px`;
    return;
  }
  keybar.style.bottom = '';
  if (spot.left === undefined) {
    keybar.style.left = '';
    keybar.style.top = '';
    return;
  }
  keybar.style.left = `${spot.left}px`;
  keybar.style.top = `${spot.top}px`;
}

function initKeybar() {
  const built = buildKeybar();
  keybar = built.bar;
  preview = built.badge;

  document.addEventListener('focusin', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLElement) || !isEligibleInput(input)) return;
    activeInput = input;
    input.classList.add('id-input-glass');
    placeKeybar(input);
  });

  document.addEventListener('focusout', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLElement)) return;
    setTimeout(() => {
      if (document.activeElement === input || keybar?.contains(document.activeElement)) return;
      if (activeInput === input) {
        keybar.hidden = true;
        keybar.classList.remove('is-open');
        input.classList.remove('id-input-glass');
        activeInput = null;
      }
    }, 140);
  });

  const reflow = () => {
    if (activeInput && keybar && !keybar.hidden) placeKeybar(activeInput);
  };
  window.addEventListener('resize', reflow, { passive: true });
  window.addEventListener('scroll', reflow, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', reflow);
    window.visualViewport.addEventListener('scroll', reflow);
  }
}

function initAccordions() {
  document.querySelectorAll('details').forEach((details) => {
    const summary = details.querySelector('summary');
    if (!summary || details.dataset.accordionReady === 'true') return;
    details.dataset.accordionReady = 'true';
    details.classList.add('id-accordion');
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      const panel = [...details.children].filter((child) => child !== summary);
      panel.forEach((node) => {
        node.classList.remove('is-opening');
        requestAnimationFrame(() => node.classList.add('is-opening'));
      });
    });
  });
}

function initFeedback() {
  document.addEventListener('invalid', (event) => {
    const field = event.target;
    if (field instanceof HTMLElement) field.classList.add('id-wiggle');
  }, true);
  document.addEventListener('animationend', (event) => {
    if (event.animationName === 'id-wiggle') event.target.classList.remove('id-wiggle');
  });
  globalThis.idilewaPulse = (element) => {
    if (!element) return;
    element.classList.remove('id-confirm');
    requestAnimationFrame(() => element.classList.add('id-confirm'));
    setTimeout(() => element.classList.remove('id-confirm'), 620);
  };
  document.addEventListener('idilewa:success', (event) => {
    const target = event.target instanceof Element ? event.target : document.body;
    globalThis.idilewaPulse(target);
  });
}

function initChatBubbles() {
  const logs = document.querySelectorAll('.tutorChatLog');
  logs.forEach((log) => {
    const observer = new MutationObserver((records) => {
      records.forEach((record) => {
        [...record.addedNodes].forEach((node, index) => {
          if (!(node instanceof HTMLElement)) return;
          node.classList.add('id-bubble-in');
          node.style.setProperty('--bubble-delay', `${Math.min(index, 6) * 60}ms`);
        });
      });
    });
    observer.observe(log, { childList: true });
  });
}

export function initGlassUi(win = globalThis) {
  if (typeof document === 'undefined') return;
  if (win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
    initAccordions();
    initFeedback();
    return;
  }
  initSegmented();
  initActionLips();
  initKeybar();
  initAccordions();
  initFeedback();
  initChatBubbles();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initGlassUi(), { once: true });
  } else {
    initGlassUi();
  }
}
