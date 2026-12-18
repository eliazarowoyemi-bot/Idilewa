/*
 * The motion that belongs to learning itself: the code output types itself out,
 * the learner stories slide in the direction you asked for, and a finished run
 * gets a small green pulse. Wraps the page's own globals, so nothing here
 * duplicates their logic.
 */

const TYPE_SPEED_MS = 16;

export function typeText(element, text, { speed = TYPE_SPEED_MS, onDone } = {}) {
  if (!element) return () => {};
  element.textContent = '';
  element.classList.add('id-typing');
  let index = 0;
  let timer = 0;
  const step = () => {
    index += 1;
    element.textContent = String(text).slice(0, index);
    if (index < String(text).length) {
      timer = setTimeout(step, speed);
      return;
    }
    element.classList.remove('id-typing');
    onDone?.();
  };
  step();
  return () => {
    clearTimeout(timer);
    element.classList.remove('id-typing');
  };
}

export function slideDirection(previousIndex, nextIndex) {
  if (!Number.isFinite(previousIndex) || !Number.isFinite(nextIndex)) return 0;
  if (nextIndex === previousIndex) return 0;
  return nextIndex > previousIndex ? 1 : -1;
}

function reduced() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function wrapCodeRunner() {
  const original = globalThis.runIdilewaCode;
  if (typeof original !== 'function' || original.__idWrapped) return;
  const wrapped = function wrappedCodeRunner(...args) {
    const result = original.apply(this, args);
    const output = document.getElementById('codeResult');
    if (!output) return result;
    const text = output.textContent || '';
    if (!reduced() && text) typeText(output, text);
    globalThis.idilewaPulse?.(output);
    return result;
  };
  wrapped.__idWrapped = true;
  globalThis.runIdilewaCode = wrapped;
}

function wrapStoryMover() {
  const original = globalThis.moveTest;
  if (typeof original !== 'function' || original.__idWrapped) return;
  const wrapped = function wrappedStoryMover(direction, ...rest) {
    const windowEl = document.querySelector('.testWindow');
    const className = Number(direction) < 0 ? 'id-slide-prev' : 'id-slide-next';
    if (windowEl && !reduced()) {
      windowEl.classList.remove('id-slide-prev', 'id-slide-next');
      void windowEl.offsetWidth;
      windowEl.classList.add(className);
      setTimeout(() => windowEl.classList.remove(className), 420);
    }
    return original.call(this, direction, ...rest);
  };
  wrapped.__idWrapped = true;
  globalThis.moveTest = wrapped;
}

function tagCodeSurface() {
  const output = document.getElementById('codeResult');
  if (output) output.classList.add('id-code-output');
  const input = document.getElementById('codeMessage');
  if (input) input.classList.add('id-code-input');
}

export function initLearningMotion() {
  if (typeof document === 'undefined') return;
  wrapCodeRunner();
  wrapStoryMover();
  tagCodeSurface();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initLearningMotion(), { once: true });
  } else {
    initLearningMotion();
  }
}
