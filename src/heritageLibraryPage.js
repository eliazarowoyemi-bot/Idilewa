import {
  AGE_GROUPS,
  BOOKS,
  HERITAGE_VERSION,
  ageBookCounts,
  ageCountLabel,
  bookMetaLabel,
  catalogueLabel,
  filterHeritageBooks,
  findBook,
  heritageTotals,
  languageCodeFor,
  languageLabelFor,
  readingFor,
} from './heritageLibraryCatalog.js';

const byId = (id) => document.getElementById(id);
const SITE_LANGUAGE_KEY = 'idilewa-site-language';
const APP_LANGUAGE_KEY = 'idilewa-app-language';
const FAVOURITES_KEY = 'idilewa-heritage-favourites';

const el = (name, className, content) => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
};

function readPreferredLanguage() {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(SITE_LANGUAGE_KEY)
      || window.localStorage.getItem(APP_LANGUAGE_KEY)
      || 'en';
    return languageCodeFor(stored);
  } catch {
    return 'en';
  }
}

function readFavourites() {
  if (typeof window === 'undefined') return new Set();
  try {
    const saved = JSON.parse(window.localStorage.getItem(FAVOURITES_KEY) || '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

const state = {
  age: '',
  onlyMyLanguage: false,
  language: readPreferredLanguage(),
  favourites: readFavourites(),
};

let lastTrigger = null;

function saveFavourites() {
  try {
    window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify([...state.favourites]));
  } catch {
    // Favourites are a convenience; a blocked storage write must not break the page.
  }
}

function heartIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 20.2c-.3 0-.6-.1-.8-.3C7.1 16.6 3.5 13.4 3.5 9.4 3.5 6.6 5.7 4.5 8.4 4.5c1.5 0 2.8.7 3.6 1.8.8-1.1 2.1-1.8 3.6-1.8 2.7 0 4.9 2.1 4.9 4.9 0 4-3.6 7.2-7.7 10.5-.2.2-.5.3-.8.3Z');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.9');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function ageImage(img) {
  const node = el('img', 'lib-age-img');
  node.src = img.src;
  node.srcset = img.srcset;
  node.sizes = '(max-width: 640px) 50vw, (max-width: 980px) 46vw, 360px';
  node.width = img.width;
  node.height = img.height;
  node.alt = img.alt;
  node.loading = 'lazy';
  node.decoding = 'async';
  return node;
}

function renderAgeGroups() {
  const grid = byId('age-grid');
  if (!grid) return;
  const counts = ageBookCounts();
  grid.replaceChildren();
  for (const group of AGE_GROUPS) {
    const card = el('article', `lib-age lib-age--${group.tone}${group.age === '16+' ? ' lib-age--wide' : ''}`);
    card.append(ageImage(group.image));

    const body = el('div', 'lib-age-body');
    body.append(el('span', 'lib-age-pill', group.label));
    body.append(el('h3', 'lib-age-name', group.name));
    body.append(el('p', 'lib-age-meta', ageCountLabel(counts[group.age] || 0)));

    const button = el('button', 'lib-age-action', 'Explore the library');
    button.type = 'button';
    button.dataset.action = 'heritage-age';
    button.dataset.age = group.age;
    button.setAttribute('aria-pressed', String(state.age === group.age));
    body.append(button);
    card.append(body);
    grid.append(card);
  }
}

function renderStats() {
  const stats = byId('library-stats');
  const catalogue = byId('library-catalogue-link');
  if (stats) {
    const totals = heritageTotals();
    stats.replaceChildren(
      el('strong', 'lib-stats-version', HERITAGE_VERSION),
      ` · ${totals.books} Books · ${totals.chapters} Chapters · ${totals.passages} Passages`,
    );
  }
  if (catalogue) catalogue.textContent = catalogueLabel(BOOKS.length);
}

function languagePills(book) {
  const row = el('div', 'lib-langs');
  row.setAttribute('aria-label', `Languages available for ${book.title}`);
  for (const language of book.languages) {
    const current = languageLabelFor(state.language) === language;
    const pill = el('span', `lib-lang${current ? ' is-current' : ''}`, language);
    if (current) pill.setAttribute('aria-current', 'true');
    row.append(pill);
  }
  return row;
}

function bookCard(book) {
  const card = el('article', 'lib-book');
  card.dataset.id = book.id;

  const img = el('img', 'lib-book-img');
  img.src = book.image.src;
  img.srcset = book.image.srcset;
  img.sizes = '(max-width: 640px) 50vw, (max-width: 980px) 33vw, 280px';
  img.width = book.image.width;
  img.height = book.image.height;
  img.alt = book.image.alt;
  img.loading = 'lazy';
  img.decoding = 'async';

  const body = el('div', 'lib-book-body');
  const top = el('div', 'lib-book-top');
  top.append(el('span', 'lib-age-pill', `Ages ${book.age}`));

  const fav = el('button', 'lib-fav');
  fav.type = 'button';
  fav.dataset.action = 'heritage-favourite';
  fav.dataset.id = book.id;
  const saved = state.favourites.has(book.id);
  fav.setAttribute('aria-pressed', String(saved));
  fav.setAttribute('aria-label', `${saved ? 'Remove' : 'Save'} ${book.title} ${saved ? 'from' : 'to'} favourites`);
  fav.append(heartIcon());
  top.append(fav);

  const title = el('h3', 'lib-book-title', book.title);
  const meta = el('p', 'lib-book-meta', bookMetaLabel(book));

  const foot = el('div', 'lib-book-foot');
  const read = el('button', 'lib-read', 'Read now');
  read.type = 'button';
  read.dataset.action = 'heritage-read';
  read.dataset.id = book.id;
  read.setAttribute('aria-label', `Read ${book.title} now`);
  foot.append(read, languagePills(book));

  body.append(top, title, meta, foot);
  card.append(img, body);
  return card;
}

function renderBooks() {
  const grid = byId('book-grid');
  const status = byId('library-status');
  const empty = byId('library-empty');
  if (!grid) return;

  const filters = {
    age: state.age,
    language: state.onlyMyLanguage ? state.language : '',
  };
  const books = filterHeritageBooks(BOOKS, filters);
  grid.replaceChildren(...books.map(bookCard));
  grid.hidden = books.length === 0;

  if (empty) {
    empty.hidden = books.length !== 0;
    const emptyCopy = empty.querySelector('[data-empty-copy]');
    if (emptyCopy) {
      emptyCopy.textContent = state.onlyMyLanguage
        ? `No books for Ages ${state.age || 'all ages'} are ready in ${languageLabelFor(state.language)} yet. Try another age group or switch off the language filter.`
        : 'No books match these filters. Try another age group.';
    }
  }

  if (status) {
    const language = languageLabelFor(state.language);
    if (state.age && state.onlyMyLanguage) {
      status.textContent = `Showing ${books.length} of ${BOOKS.length} books for Ages ${state.age}, available in ${language}.`;
    } else if (state.age) {
      status.textContent = `Showing ${books.length} of ${BOOKS.length} books for Ages ${state.age}.`;
    } else if (state.onlyMyLanguage) {
      status.textContent = `Showing ${books.length} of ${BOOKS.length} books available in ${language}.`;
    } else {
      status.textContent = `Showing all ${BOOKS.length} books.`;
    }
  }

  for (const button of document.querySelectorAll('[data-action="heritage-age"]')) {
    button.setAttribute('aria-pressed', String(button.dataset.age === state.age));
    if (button.dataset.age === state.age) {
      button.closest('.lib-age')?.classList.add('is-selected');
    } else {
      button.closest('.lib-age')?.classList.remove('is-selected');
    }
  }
}

function closeDialog(id = 'reader') {
  const dialog = byId(id);
  if (dialog?.open) dialog.close();
}

function closeButton(label, onClick) {
  const close = el('button', 'lib-reader-close');
  close.type = 'button';
  close.setAttribute('aria-label', label);
  close.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  close.addEventListener('click', onClick);
  return close;
}

function renderBookshelf() {
  const dialog = byId('bookshelf');
  const body = byId('bookshelf-body');
  if (!dialog || !body) return;

  body.replaceChildren();
  const head = el('div', 'lib-shelf-head');
  const heading = el('div');
  const title = el('h2', 'lib-shelf-title', 'My bookshelf');
  title.id = 'bookshelf-title';
  heading.append(title, el('p', 'lib-shelf-copy', 'Save favourite stories on this device.'));
  const close = closeButton('Close bookshelf', () => closeDialog('bookshelf'));
  close.classList.add('lib-shelf-close');
  head.append(heading, close);
  body.append(head);

  const books = BOOKS.filter((book) => state.favourites.has(book.id));
  if (books.length === 0) {
    body.append(el('div', 'lib-shelf-empty', 'Tap the heart on a story to save it here.'));
  } else {
    const list = el('ul', 'lib-shelf-list');
    for (const book of books) {
      const item = el('li', 'lib-shelf-item');
      const img = el('img', 'lib-shelf-img');
      img.src = book.image.src;
      img.srcset = book.image.srcset;
      img.sizes = '64px';
      img.width = 64;
      img.height = 64;
      img.alt = book.image.alt;
      img.loading = 'lazy';
      img.decoding = 'async';

      const info = el('div', 'lib-shelf-info');
      info.append(el('h3', 'lib-shelf-book-title', book.title));
      info.append(el('p', 'lib-shelf-meta', `Ages ${book.age} · ${bookMetaLabel(book)}`));

      const actions = el('div', 'lib-shelf-actions');
      const read = el('button', 'lib-read', 'Read now');
      read.type = 'button';
      read.dataset.action = 'heritage-read';
      read.dataset.id = book.id;
      read.setAttribute('aria-label', `Read ${book.title} now`);
      const remove = el('button', 'lib-shelf-remove', 'Remove');
      remove.type = 'button';
      remove.dataset.action = 'heritage-shelf-remove';
      remove.dataset.id = book.id;
      remove.setAttribute('aria-label', `Remove ${book.title} from your bookshelf`);
      actions.append(read, remove);

      item.append(img, info, actions);
      list.append(item);
    }
    body.append(list);
  }

  const back = el('button', 'lib-reader-back lib-shelf-back', 'Back to the library');
  back.type = 'button';
  back.addEventListener('click', () => closeDialog('bookshelf'));
  body.append(back);
}

function openBookshelf(trigger) {
  const dialog = byId('bookshelf');
  if (!dialog) return;
  lastTrigger = trigger;
  renderBookshelf();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.lib-shelf-close')?.focus();
}

function openReader(book, trigger) {
  const dialog = byId('reader');
  const body = byId('reader-body');
  if (!dialog || !body || !book) return;

  lastTrigger = trigger;
  body.replaceChildren();

  const close = closeButton('Close book', () => closeDialog('reader'));

  const hero = el('div', 'lib-reader-hero');
  const image = el('img');
  image.src = book.image.src;
  image.srcset = book.image.srcset;
  image.sizes = '(max-width: 720px) 100vw, 640px';
  image.width = book.image.width;
  image.height = book.image.height;
  image.alt = book.image.alt;
  image.decoding = 'async';
  hero.append(image, close);

  const reading = readingFor(book, state.language);
  const content = el('div', 'lib-reader-content');
  const head = el('div', 'lib-reader-head');
  head.append(el('span', 'lib-age-pill', `Ages ${book.age}`));
  const title = el('h2', 'lib-reader-title', book.title);
  title.id = 'reader-title';
  head.append(title, el('p', 'lib-reader-meta', bookMetaLabel(book)));
  const languages = el('p', 'lib-reader-languages', `Reading in ${reading.label} · Available in ${book.languages.join(', ')}`);
  head.append(languages);
  content.append(head);

  const chapters = el('div', 'lib-reader-chapters');
  reading.passages.forEach(([heading, passage], index) => {
    const article = el('article', 'lib-chapter');
    article.append(el('p', 'lib-chapter-label', `Chapter ${String(index + 1).padStart(2, '0')}`));
    article.append(el('h3', '', heading));
    const text = el('p', '', passage);
    if (reading.code !== 'en') text.lang = reading.code;
    article.append(text);
    chapters.append(article);
  });
  content.append(chapters);

  if (reading.passages.length < book.chapters) {
    content.append(el('p', 'lib-reader-note', 'More chapters are added as each story is reviewed.'));
  }

  const back = el('button', 'lib-reader-back', 'Back to the library');
  back.type = 'button';
  back.addEventListener('click', () => closeDialog('reader'));
  content.append(back);

  body.append(hero, content);
  dialog.showModal();
  close.focus();
}

function resetFilters() {
  state.age = '';
  state.onlyMyLanguage = false;
  const checkbox = byId('my-language');
  if (checkbox) checkbox.checked = false;
  renderAgeGroups();
  renderBooks();
}

function scrollToLibrary(sectionId) {
  const target = byId(sectionId);
  if (!target) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'instant' : 'smooth', block: 'start' });
}

function boot() {
  const ageGrid = byId('age-grid');
  const bookGrid = byId('book-grid');
  const dialog = byId('reader');
  if (!ageGrid || !bookGrid) return;

  renderStats();
  renderAgeGroups();
  renderBooks();

  const checkbox = byId('my-language');
  if (checkbox) {
    const current = languageLabelFor(state.language);
    const hint = byId('my-language-hint');
    if (hint) hint.textContent = `Current language: ${current}.`;
    checkbox.addEventListener('change', () => {
      state.onlyMyLanguage = checkbox.checked;
      renderBooks();
    });
  }

  byId('library-catalogue-link')?.addEventListener('click', (event) => {
    event.preventDefault();
    resetFilters();
    scrollToLibrary('reading-adventure');
  });

  byId('library-empty-reset')?.addEventListener('click', () => {
    resetFilters();
    checkbox?.focus();
  });

  byId('explore-collections')?.addEventListener('click', () => {
    resetFilters();
    scrollToLibrary('age-groups');
  });

  const shelfTrigger = byId('open-bookshelf');
  shelfTrigger?.addEventListener('click', () => openBookshelf(shelfTrigger));

  document.addEventListener('click', (event) => {
    const trigger = event.target instanceof Element
      ? event.target.closest('[data-action]')
      : null;
    if (!trigger) return;
    const action = trigger.dataset.action;

    if (action === 'heritage-age') {
      const age = trigger.dataset.age || '';
      state.age = state.age === age ? '' : age;
      renderAgeGroups();
      renderBooks();
      const active = [...document.querySelectorAll('[data-action="heritage-age"]')]
        .find((button) => button.dataset.age === state.age) || trigger;
      active.focus({ preventScroll: true });
      scrollToLibrary('reading-adventure');
      return;
    }

    if (action === 'heritage-favourite') {
      const id = trigger.dataset.id;
      if (!id) return;
      if (state.favourites.has(id)) state.favourites.delete(id);
      else state.favourites.add(id);
      saveFavourites();
      const book = findBook(id);
      const saved = state.favourites.has(id);
      trigger.setAttribute('aria-pressed', String(saved));
      if (book) {
        trigger.setAttribute('aria-label', `${saved ? 'Remove' : 'Save'} ${book.title} ${saved ? 'from' : 'to'} favourites`);
      }
      return;
    }

    if (action === 'heritage-shelf-remove') {
      const id = trigger.dataset.id;
      if (!id) return;
      state.favourites.delete(id);
      saveFavourites();
      renderBooks();
      renderBookshelf();
      byId('bookshelf')?.querySelector('.lib-shelf-close')?.focus();
      return;
    }

    if (action === 'heritage-read') {
      const book = findBook(trigger.dataset.id);
      if (byId('bookshelf')?.open) closeDialog('bookshelf');
      openReader(book, trigger.closest('#bookshelf') ? shelfTrigger : trigger);
    }
  });

  for (const id of ['reader', 'bookshelf']) {
    const layer = byId(id);
    layer?.addEventListener('click', (event) => {
      if (event.target === layer) closeDialog(id);
    });
    layer?.addEventListener('close', () => {
      lastTrigger?.focus({ preventScroll: true });
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { BOOKS, state };
