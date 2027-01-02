import {
  COURSES,
  COURSE_AUDIENCES,
  COURSE_AUDIENCE_LABELS,
  COURSE_CATEGORIES,
  COURSE_CATEGORY_TABS,
  COURSE_FORMATS,
  COURSE_FORMAT_LABELS,
  courseCountLabel,
  filterCourses,
  groupCourses,
} from './coursesCatalog.js';

const byId = (id) => document.getElementById(id);

const el = (name, className, content) => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
};

let lastTrigger = null;

function fillSelect(select, options, labels) {
  if (!select) return;
  for (const value of options) {
    const option = el('option', '', labels[value] || value);
    option.value = value;
    select.append(option);
  }
}

function readFilters() {
  const search = byId('search');
  const format = byId('format');
  const audience = byId('audience');
  return {
    query: search ? search.value : '',
    format: format ? format.value : 'All',
    audience: audience ? audience.value : 'All',
  };
}

function openDetail(course, trigger) {
  const dialog = byId('details');
  const body = byId('detail-body');
  if (!dialog || !body) return;
  lastTrigger = trigger;
  body.replaceChildren();

  const close = el('button', 'close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close programme details');
  close.addEventListener('click', () => dialog.close());

  const title = el('h2', '', course.title);
  title.id = 'detail-title';

  body.append(close, el('span', 'format', course.format), title, el('p', '', course.description));
  if (course.age) body.append(el('p', '', `Age: ${course.age}`));
  if (course.duration) body.append(el('p', '', `Duration: ${course.duration}`));

  const list = el('ul');
  for (const outcome of course.outcomes) list.append(el('li', '', outcome));
  body.append(el('h3', '', 'What you will learn'), list);
  if (course.note) body.append(el('p', '', course.note));

  const back = el('button', 'button', 'Back to courses');
  back.type = 'button';
  back.addEventListener('click', () => dialog.close());
  body.append(back);

  dialog.showModal();
  close.focus();
}

const state = { category: 'All' };

function resetFilters() {
  state.category = 'All';
  const search = byId('search');
  const format = byId('format');
  const audience = byId('audience');
  if (search) search.value = '';
  if (format) format.value = 'All';
  if (audience) audience.value = 'All';
}

function render() {
  const tabs = byId('tabs');
  const results = byId('results');
  const list = byId('course-list');
  if (!tabs || !results || !list) return;

  const items = filterCourses({ ...readFilters(), category: state.category });
  results.textContent = courseCountLabel(items.length);
  for (const tab of tabs.children) {
    tab.setAttribute('aria-pressed', String(tab.dataset.category === state.category));
  }

  list.replaceChildren();
  for (const group of groupCourses(items)) {
    const section = el('section', 'course-section');
    const header = el('div', 'section-header');
    const headingText = el('div');
    headingText.append(el('h2', '', group.category), el('p', '', group.subtitle));
    header.append(headingText);
    section.append(header);

    const grid = el('div', 'cards');
    for (const course of group.courses) {
      const card = el('article', 'course');
      const art = el('div', `art ${course.colour}`);
      art.setAttribute('aria-hidden', 'true');
      art.append(el('div', 'symbol', course.symbol));
      const body = el('div', 'card-body');
      const button = el('button', 'card-link');
      button.type = 'button';
      button.append(el('span', 'card-link-label', 'View programme'), el('span', 'card-link-arrow', '→'));
      button.setAttribute('aria-label', `View ${course.title}`);
      button.addEventListener('click', () => openDetail(course, button));
      body.append(el('span', 'format', course.format), el('h3', '', course.title), el('p', '', course.description), button);
      card.append(art, body);
      grid.append(card);
    }
    section.append(grid);
    list.append(section);
  }

  if (!items.length) {
    const empty = el('div', 'empty');
    empty.append(el('h3', '', 'No matching programmes'), el('p', '', 'Try another search or reset the filters.'));
    const button = el('button', 'button', 'Reset filters');
    button.type = 'button';
    button.addEventListener('click', () => {
      resetFilters();
      render();
    });
    empty.append(button);
    list.append(empty);
  }
}

function boot() {
  const tabs = byId('tabs');
  const dialog = byId('details');
  if (!tabs) return;

  fillSelect(byId('format'), COURSE_FORMATS, COURSE_FORMAT_LABELS);
  fillSelect(byId('audience'), COURSE_AUDIENCES, COURSE_AUDIENCE_LABELS);

  for (const name of COURSE_CATEGORY_TABS) {
    const button = el('button', 'tab', name);
    button.type = 'button';
    button.dataset.category = name;
    button.setAttribute('aria-pressed', String(name === 'All'));
    button.addEventListener('click', () => {
      state.category = name;
      render();
    });
    tabs.append(button);
  }

  for (const field of ['search', 'format', 'audience']) {
    byId(field)?.addEventListener(field === 'search' ? 'input' : 'change', render);
  }

  // Header shortcuts are filters, not a second catalogue.
  for (const link of document.querySelectorAll('a[data-mode], a[data-category]')) {
    link.addEventListener('click', () => {
      resetFilters();
      if (link.dataset.mode) {
        const format = byId('format');
        if (format) format.value = link.dataset.mode;
      }
      if (link.dataset.category) {
        state.category = COURSE_CATEGORIES.includes(link.dataset.category) ? link.dataset.category : 'All';
      }
      render();
    });
  }

  dialog?.addEventListener('close', () => lastTrigger?.focus());

  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { COURSES, state };
