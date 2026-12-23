/**
 * Idilewa UI system — small, dependency-free helpers shared by every page.
 * Importing this module wires the declarative motion hooks and exposes the
 * feedback helpers used by forms, buttons and async actions.
 */
import { initMotion } from './motion.js';

export function toast(message, { tone = 'info', timeout = 3200, root = globalThis.document } = {}) {
  if (!root?.body) return null;
  const node = root.createElement('div');
  node.className = 'id-toast';
  node.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  node.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
  if (tone !== 'info') node.dataset.tone = tone;
  node.textContent = message;
  root.body.append(node);
  const remove = () => node.remove();
  if (timeout > 0) setTimeout(remove, timeout);
  return { node, remove };
}

/** Toggle a field's error state. The shake lives in CSS, so this stays cheap. */
export function setFieldError(field, message) {
  if (!field) return;
  field.classList.add('is-invalid');
  const error = field.querySelector('.id-field__error');
  if (error) {
    error.textContent = message;
    error.hidden = false;
  }
  const input = field.querySelector('input, textarea, select');
  input?.setAttribute('aria-invalid', 'true');
}

export function clearFieldError(field) {
  if (!field) return;
  field.classList.remove('is-invalid');
  const error = field.querySelector('.id-field__error');
  if (error) error.hidden = true;
  field.querySelector('input, textarea, select')?.removeAttribute('aria-invalid');
}

/** Loading state that keeps the button width locked, so nothing jumps. */
export function setButtonLoading(button, loading) {
  if (!button) return;
  button.classList.toggle('is-loading', Boolean(loading));
  button.toggleAttribute('aria-busy', Boolean(loading));
  if (loading) button.setAttribute('disabled', '');
  else button.removeAttribute('disabled');
}

function bindFields(root) {
  root.querySelectorAll('.id-field').forEach((field) => {
    const input = field.querySelector('input, textarea, select');
    if (!input || field.dataset.fieldBound === 'true') return;
    field.dataset.fieldBound = 'true';
    input.addEventListener('input', () => clearFieldError(field), { passive: true });
  });
}

export function initUI(root = globalThis.document) {
  if (!root?.querySelectorAll) return;
  initMotion(root);
  bindFields(root);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initUI());
  else initUI();
}
