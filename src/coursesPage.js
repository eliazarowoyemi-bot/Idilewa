import {
  COURSES,
  COURSE_AUDIENCES,
  COURSE_FORMATS,
  COURSE_SUBJECTS,
  courseCountLabel,
  filterCourses,
  foldCourseText,
  groupCourses,
} from './coursesCatalog.js';

const byId = (id) => document.getElementById(id);

const state = {
  query: '',
  subject: 'all',
  format: 'all',
  audience: 'everyone',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const subjectIds = new Set(COURSE_SUBJECTS.map((subject) => subject.id));
const formatIds = new Set(COURSE_FORMATS.map((format) => format.id));
const audienceIds = new Set(COURSE_AUDIENCES.map((audience) => audience.id));

/** A shared link keeps its filters, so a tutor can send one address. */
function readState() {
  const params = new URLSearchParams(window.location.search);
  const query = params.get('q') || '';
  const subject = params.get('subject') || 'all';
  const format = params.get('format') || 'all';
  const audience = params.get('audience') || 'everyone';
  state.query = foldCourseText(query) ? query : '';
  state.subject = subjectIds.has(subject) ? subject : 'all';
  state.format = formatIds.has(format) ? format : 'all';
  state.audience = audienceIds.has(audience) ? audience : 'everyone';
}

function writeState() {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set('q', state.query.trim());
  if (state.subject !== 'all') params.set('subject', state.subject);
  if (state.format !== 'all') params.set('format', state.format);
  if (state.audience !== 'everyone') params.set('audience', state.audience);
  const search = params.toString();
  const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', url);
}

function fillSelect(select, options, selected) {
  if (!select) return;
  select.innerHTML = options
    .map((option) => `<option value="${escapeHtml(option.id)}"${option.id === selected ? ' selected' : ''}>${escapeHtml(option.label)}</option>`)
    .join('');
}

function renderChips() {
  const container = byId('coursesChips');
  if (!container) return;
  const chips = [{ id: 'all', label: 'All' }, ...COURSE_SUBJECTS.map(({ id, label }) => ({ id, label }))];
  container.innerHTML = chips
    .map((chip) => {
      const selected = chip.id === state.subject;
      return `<button type="button" class="courses-chip${selected ? ' is-selected' : ''}" data-subject="${escapeHtml(chip.id)}" aria-pressed="${selected}">${escapeHtml(chip.label)}</button>`;
    })
    .join('');
}

function courseCard(course) {
  return `
    <article class="course-card">
      <div class="course-card__art" aria-hidden="true">
        <span class="course-card__glyph">${escapeHtml(course.glyph)}</span>
      </div>
      <div class="course-card__body">
        <p class="course-card__badge">${escapeHtml(course.format === 'live' ? 'Live classes' : 'Self-paced')}</p>
        <h3 class="course-card__title">${escapeHtml(course.title)}</h3>
        <p class="course-card__summary">${escapeHtml(course.summary)}</p>
        <a class="course-card__link" href="${escapeHtml(course.href)}">View programme <span aria-hidden="true">→</span></a>
      </div>
    </article>`;
}

function renderGroups(courses) {
  const container = byId('coursesGroups');
  if (!container) return;
  container.innerHTML = groupCourses(courses)
    .map(({ subject, courses: group }) => `
      <section class="courses-group" aria-labelledby="subject-${escapeHtml(subject.id)}">
        <h3 class="courses-group__title" id="subject-${escapeHtml(subject.id)}">${escapeHtml(subject.label)}</h3>
        <p class="courses-group__blurb">${escapeHtml(subject.blurb)}</p>
        <div class="courses-grid">${group.map(courseCard).join('')}</div>
      </section>`)
    .join('');
}

function render() {
  const courses = filterCourses(state);
  renderChips();
  renderGroups(courses);
  const count = byId('coursesCount');
  if (count) count.textContent = courseCountLabel(courses.length);
  const empty = byId('coursesEmpty');
  if (empty) empty.hidden = courses.length > 0;
  writeState();
}

function bind() {
  const query = byId('coursesQuery');
  const format = byId('coursesFormat');
  const audience = byId('coursesAudience');
  const form = byId('coursesFilters');

  fillSelect(format, COURSE_FORMATS, state.format);
  fillSelect(audience, COURSE_AUDIENCES, state.audience);
  if (query) query.value = state.query;

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    render();
  });

  query?.addEventListener('input', () => {
    state.query = query.value;
    render();
  });

  format?.addEventListener('change', () => {
    state.format = formatIds.has(format.value) ? format.value : 'all';
    render();
  });

  audience?.addEventListener('change', () => {
    state.audience = audienceIds.has(audience.value) ? audience.value : 'everyone';
    render();
  });

  byId('coursesChips')?.addEventListener('click', (event) => {
    const chip = event.target instanceof Element ? event.target.closest('[data-subject]') : null;
    if (!chip) return;
    const next = chip.dataset.subject;
    state.subject = subjectIds.has(next) ? next : 'all';
    render();
  });

  byId('coursesReset')?.addEventListener('click', () => {
    state.query = '';
    state.subject = 'all';
    state.format = 'all';
    state.audience = 'everyone';
    if (query) query.value = '';
    if (format) format.value = 'all';
    if (audience) audience.value = 'everyone';
    render();
  });

  // "Live classes" is a filter, not a second catalogue.
  for (const link of document.querySelectorAll('[data-live-classes]')) {
    link.addEventListener('click', () => {
      state.format = 'live';
      state.subject = 'all';
      if (format) format.value = 'live';
      render();
    });
  }
}

function boot() {
  readState();
  bind();
  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { COURSES, state };
