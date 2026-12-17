// Deterrent only. It cannot stop a determined attacker: the code a browser runs
// is public, and tools like curl, view-source or another browser ignore all of
// this. It also must never cost a real visitor their page, so it only swallows
// the usual shortcuts and the right-click menu. It never navigates, reloads or
// blocks the page.
const BLOCKED_COMBOS = new Set(['i', 'j', 'c', 's']);

export function isDevtoolsShortcut(event) {
  if (event.key === 'F12') return true;
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  const key = String(event.key).toLowerCase();
  if (event.shiftKey) return BLOCKED_COMBOS.has(key);
  return key === 'u';
}

function swallow(event) {
  if (!isDevtoolsShortcut(event)) return;
  event.preventDefault();
  event.stopPropagation();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('keydown', swallow, true);
  document.addEventListener('contextmenu', (event) => event.preventDefault());
}
