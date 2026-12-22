/* The pre-landing language choice is the same preference the app shell reads,
   so a visitor who picks Yorùbá here lands in a Yorùbá app. */
const LANG_KEY = 'idilewa-app-language';
const LANGUAGES = ['Yorùbá', 'Igbo', 'Hausa', 'Swahili'];

const picker = document.getElementById('langPicker');
const trigger = document.getElementById('langTrigger');
const menu = document.getElementById('langMenu');
const valueLabel = document.getElementById('langValue');
const options = menu ? Array.from(menu.querySelectorAll('[role="option"]')) : [];

function readLanguage() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    return LANGUAGES.includes(saved) ? saved : '';
  } catch {
    return '';
  }
}

function saveLanguage(value) {
  if (!LANGUAGES.includes(value)) return;
  try {
    localStorage.setItem(LANG_KEY, value);
  } catch {
    /* Private mode: the choice still holds for this page. */
  }
}

function selectedIndex() {
  const index = options.findIndex((item) => item.getAttribute('aria-selected') === 'true');
  return index === -1 ? 0 : index;
}

let isOpen = false;
let activeIndex = 0;

function setActive(index) {
  if (!options.length) return;
  activeIndex = (index + options.length) % options.length;
  options.forEach((item, i) => item.classList.toggle('is-active', i === activeIndex));
  trigger.setAttribute('aria-activedescendant', options[activeIndex].id);
}

function clearActive() {
  options.forEach((item) => item.classList.remove('is-active'));
  trigger.removeAttribute('aria-activedescendant');
}

function setOpen(next) {
  if (!picker || !trigger) return;
  isOpen = next;
  picker.dataset.open = String(next);
  trigger.setAttribute('aria-expanded', String(next));
  if (next) {
    setActive(selectedIndex());
  } else {
    clearActive();
  }
}

function applyLanguage(value, { persist = true } = {}) {
  const option = options.find((item) => item.dataset.value === value);
  if (!option) return;
  options.forEach((item) => item.setAttribute('aria-selected', String(item === option)));
  if (valueLabel) valueLabel.textContent = option.dataset.label || value;
  if (persist) saveLanguage(value);
}

function choose(index) {
  const option = options[index];
  if (!option) return;
  applyLanguage(option.dataset.value);
  setOpen(false);
  trigger.focus({ preventScroll: true });
}

if (picker && trigger && menu) {
  const saved = readLanguage();
  if (saved) applyLanguage(saved, { persist: false });

  trigger.addEventListener('click', () => setOpen(!isOpen));

  trigger.addEventListener('keydown', (event) => {
    const { key } = event;

    if (!isOpen) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (key === 'ArrowDown') {
      event.preventDefault();
      setActive(activeIndex + 1);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      setActive(activeIndex - 1);
    } else if (key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (key === 'End') {
      event.preventDefault();
      setActive(options.length - 1);
    } else if (key === 'Enter' || key === ' ') {
      /* Handled here so the button's own activation does not toggle it shut. */
      event.preventDefault();
      choose(activeIndex);
    } else if (key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (key === 'Tab') {
      setOpen(false);
    }
  });

  options.forEach((option, index) => {
    option.addEventListener('pointerenter', () => setActive(index));
    option.addEventListener('click', () => choose(index));
  });

  document.addEventListener('pointerdown', (event) => {
    if (isOpen && !picker.contains(event.target)) setOpen(false);
  });
}

document.querySelectorAll('[data-language]').forEach((card) => {
  card.addEventListener('click', () => {
    saveLanguage(card.dataset.language);
    applyLanguage(card.dataset.language, { persist: false });
  });
});
