/* The pre-landing language choice is the same preference the app shell reads,
   so a visitor who picks Yorùbá here lands in a Yorùbá app. */
const LANG_KEY = 'idilewa-app-language';
const LANGUAGES = ['Yorùbá', 'Igbo', 'Hausa', 'Swahili'];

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

const select = document.getElementById('learningLanguage');
if (select) {
  const saved = readLanguage();
  if (saved) select.value = saved;
  select.addEventListener('change', () => saveLanguage(select.value));
}

document.querySelectorAll('[data-language]').forEach((card) => {
  card.addEventListener('click', () => saveLanguage(card.dataset.language));
});
