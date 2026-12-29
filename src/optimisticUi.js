/**
 * Optimistic UI helpers.
 *
 * `applyPending` paints a control as busy immediately. `restore` puts the
 * original label back, which callers use when the server rejects the change.
 * `optimisticAction` wraps the two together and rethrows the server error.
 */
export function applyPending(element, { label = '', className = 'is-pending' } = {}) {
  if (!element) return () => {};
  const previous = {
    text: element.textContent,
    disabled: element.disabled,
    className: element.className,
    ariaBusy: element.getAttribute?.('aria-busy') ?? null,
  };
  if (label) element.textContent = label;
  element.disabled = true;
  element.setAttribute?.('aria-busy', 'true');
  element.classList?.add(className);

  return () => {
    element.textContent = previous.text;
    element.disabled = previous.disabled;
    if (previous.className !== undefined) element.className = previous.className;
    if (previous.ariaBusy == null) element.removeAttribute?.('aria-busy');
    else element.setAttribute?.('aria-busy', previous.ariaBusy);
    element.classList?.remove(className);
  };
}

export async function optimisticAction(element, options, work) {
  const restore = applyPending(element, options);
  try {
    return await work();
  } catch (error) {
    restore();
    throw error;
  } finally {
    restore();
  }
}
