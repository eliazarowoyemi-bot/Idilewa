/**
 * The hamburger in src/catalogueHeader.css. Courses and the Heritage Library
 * share it so the behaviour is written once: open, close on a link, close on
 * Escape with focus back on the button, close on a click outside the bar.
 */

const OPEN_LABEL = 'Close site menu';
const CLOSED_LABEL = 'Open site menu';

export function setMenuOpen(toggle, menu, open, restoreFocus = false) {
  if (!toggle || !menu) return;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? OPEN_LABEL : CLOSED_LABEL);
  menu.hidden = !open;
  if (restoreFocus) toggle.focus();
}

export function wireCatalogueHeader(root = document) {
  const header = root.querySelector('[data-idch]');
  const toggle = header?.querySelector('[data-idch-toggle]');
  const menu = header?.querySelector('[data-idch-menu]');
  if (!header || !toggle || !menu) return null;

  setMenuOpen(toggle, menu, false);

  toggle.addEventListener('click', () => {
    setMenuOpen(toggle, menu, toggle.getAttribute('aria-expanded') !== 'true');
  });

  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenuOpen(toggle, menu, false);
  });

  root.addEventListener('click', (event) => {
    if (!menu.hidden && !event.target.closest('[data-idch]')) setMenuOpen(toggle, menu, false);
  });

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      setMenuOpen(toggle, menu, false, true);
    }
  });

  return { toggle, menu };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => wireCatalogueHeader(), { once: true });
  } else {
    wireCatalogueHeader();
  }
}
