import './familyTaskStudio.css';
import {
  FAMILY_TASK_DEGREES,
  FAMILY_TASK_MODULES,
  MAX_TASK_NOTES_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  defaultPointsFor,
  draftFor,
  esc,
  renderTaskRow,
} from './familyTaskModules.js';

const LANGUAGES = ['Yorùbá', 'Igbo', 'Hausa', 'Kiswahili', 'Nigerian Pidgin', 'English'];
const REPEATS = ['None', 'Daily', 'Weekly'];

/**
 * One composer, used by the parent dashboard and the tutor workspace. It sets
 * as many tasks as the family wants: nothing here counts them, and no plan is
 * read anywhere on this path.
 */
export function createFamilyTaskStudio({
  root,
  role = 'parent',
  children = [],
  endpoint = '/api/guardian/family-tasks',
  getToken,
  onCreated,
  creditNote = '',
} = {}) {
  if (!root) throw new Error('A container is required to mount the task studio.');
  let snapshot = { children: [], tasks: [] };
  let busy = false;
  let message = { tone: '', text: '' };
  let listOpen = false;
  let rosterKey = '';
  let unlinked = [];
  let loadError = false;
  let userTyped = false;

  const isTutor = role === 'educator';
  const heading = isTutor ? 'Set work for your learner' : 'Set a task for a child';
  const intro = isTutor
    ? 'Your learner and their parent or guardian are told about every task, on their dashboard and by email. There is no limit to how many you set.'
    : 'Choose what to practise and how much of a stretch it is. Only your own children appear here, and you can set as many tasks as you like.';

  function learners() {
    const fromSnapshot = Array.isArray(snapshot.children) ? snapshot.children : [];
    const merged = new Map();
    for (const child of [...fromSnapshot, ...children]) {
      if (!child?.id) continue;
      if (!merged.has(child.id)) merged.set(child.id, child);
    }
    return [...merged.values()];
  }

  function selectOptions(entries, selected, { labelKey = 'label', valueKey = 'code' } = {}) {
    return entries.map((entry) => {
      const value = String(entry[valueKey]);
      const active = value === String(selected) ? ' selected' : '';
      return `<option value="${esc(value)}"${active}>${esc(entry[labelKey])}</option>`;
    }).join('');
  }

  function markup() {
    const roster = learners();
    const draft = draftFor('speaking', 'growing');
    const childOptions = roster.length
      ? roster.map((child) => `<option value="${esc(child.id)}">${esc(child.name || 'Learner')}</option>`).join('')
      : '<option value="">Add a child first</option>';
    const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
    const list = listOpen
      ? (tasks.length
        ? `<ul class="fts-tasks">${tasks.slice(0, 12).map(renderTaskRow).join('')}</ul>`
        : '<p class="fts-empty">No tasks yet. The first one you set will appear here.</p>')
      : '';

    const disabled = roster.length ? '' : ' disabled';
    // A child on the dashboard with no sign-in cannot receive a task. Saying so
    // beats the old dead end, where the card asked the parent to add a child
    // while their children were already listed behind it.
    const names = unlinked.map((child) => child.name).filter(Boolean);
    const who = names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      : names[0] || '';
    const loadErrorNote = loadError && !roster.length
      ? '<p class="fts-note fts-note-warn" role="status">Your children could not be loaded just now. Check your connection and refresh the page, or open Family Tasks from the menu.</p>'
      : '';
    const unlinkedNote = names.length
      ? `<p class="fts-note fts-note-warn" role="status">${esc(who)} ${names.length > 1 ? 'are' : 'is'} on your dashboard without a working sign-in, so a task cannot reach ${names.length > 1 ? 'them' : 'this child'} yet. Delete the profile in My Children and add it again, then set the task.</p>`
      : '';

    return `<section class="fts" aria-labelledby="fts-heading">
      <header class="fts-head">
        <div>
          <h2 id="fts-heading">${esc(heading)}</h2>
          <p>${esc(intro)}</p>
        </div>
        <button type="button" class="fts-link" data-fts="toggle-list" aria-expanded="${listOpen ? 'true' : 'false'}">
          ${listOpen ? 'Hide recent tasks' : 'Recent tasks'}
        </button>
      </header>
      ${creditNote ? `<p class="fts-note">${esc(creditNote)}</p>` : ''}
      ${loadErrorNote}
      ${unlinkedNote}
      <form class="fts-form" data-fts="form">
        <label class="fts-field">
          <span>Child</span>
          <select name="childId" required${disabled}>${childOptions}</select>
        </label>
        <label class="fts-field">
          <span>What kind of task</span>
          <select name="module">${selectOptions(FAMILY_TASK_MODULES, 'speaking')}</select>
        </label>
        <label class="fts-field">
          <span>How much of a stretch</span>
          <select name="degree">${selectOptions(FAMILY_TASK_DEGREES, 'growing')}</select>
        </label>
        <label class="fts-field fts-field-wide">
          <span>The task itself</span>
          <input name="title" maxlength="${MAX_TASK_TITLE_LENGTH}" required value="${esc(draft.title)}" placeholder="What should they do?"
            ${disabled}>
        </label>
        <label class="fts-field fts-field-wide">
          <span>Notes for the family <small>(optional)</small></span>
          <textarea name="description" rows="2" maxlength="${MAX_TASK_NOTES_LENGTH}" placeholder="Anything that helps them start.">${esc(draft.notes)}</textarea>
        </label>
        <label class="fts-field">
          <span>Language</span>
          <select name="language">${LANGUAGES.map((language) => `<option value="${esc(language)}">${esc(language)}</option>`).join('')}</select>
        </label>
        <label class="fts-field">
          <span>Due date <small>(optional)</small></span>
          <input type="date" name="dueAt">
        </label>
        <label class="fts-field">
          <span>Points</span>
          <input type="number" name="points" min="0" max="500" step="5" value="${draft.points}">
        </label>
        <label class="fts-field">
          <span>Repeat</span>
          <select name="repeat">${REPEATS.map((repeat) => `<option value="${esc(repeat)}">${esc(repeat)}</option>`).join('')}</select>
        </label>
        <div class="fts-actions">
          <button type="submit" class="fts-primary"${disabled}>${busy ? 'Sending…' : isTutor ? 'Send task' : 'Set task'}</button>
          <span class="fts-status" role="status" data-fts="status">${esc(message.text)}</span>
        </div>
      </form>
      <div class="fts-recent" data-fts="recent">${list}</div>
    </section>`;
  }

  function readForm(form) {
    const values = Object.fromEntries(new FormData(form).entries());
    return {
      childId: String(values.childId || ''),
      module: String(values.module || ''),
      degree: String(values.degree || ''),
      title: String(values.title || '').trim(),
      description: String(values.description || '').trim(),
      language: String(values.language || LANGUAGES[0]),
      points: Number(values.points),
      dueAt: String(values.dueAt || ''),
      repeat: String(values.repeat || 'None'),
    };
  }

  async function request(method, body) {
    const token = typeof getToken === 'function' ? await getToken() : '';
    if (!token) throw new Error('Your sign-in has expired. Sign in again and retry.');
    const response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'The task could not be saved.');
    return result;
  }

  async function refresh() {
    try {
      const result = await request('GET');
      snapshot = {
        children: Array.isArray(result.children) ? result.children : snapshot.children,
        tasks: Array.isArray(result.tasks) ? result.tasks : [],
      };
      unlinked = Array.isArray(result.unlinkedChildren) ? result.unlinkedChildren : [];
      loadError = false;
      // The roster arrives after the first paint, so repaint once it is known.
      // A form already being typed into is left alone.
      const nextRosterKey = learners().map((child) => child.id).join(',');
      if (listOpen || nextRosterKey !== rosterKey) paint();
    } catch {
      // A failed refresh must not wipe the form the family is filling in, but it
      // must not leave a blank roster looking like "no children" either.
      loadError = true;
      if (!userTyped) paint();
    }
  }

  function paint() {
    root.innerHTML = markup();
    rosterKey = learners().map((child) => child.id).join(',');
  }

  function setStatus(text, tone = '') {
    message = { text, tone };
    const node = root.querySelector('[data-fts="status"]');
    if (node) {
      node.textContent = text;
      node.dataset.tone = tone;
    }
  }

  /** Point the composer at one child, for the "Set a task" link on a child card. */
  function focusChild(childId) {
    const select = root.querySelector('select[name="childId"]');
    if (!select || !childId) return false;
    if (![...select.options].some((option) => option.value === String(childId))) return false;
    select.value = String(childId);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    root.querySelector('input[name="title"]')?.focus({ preventScroll: true });
    return true;
  }

  // The child cards live outside this component, so they ask for a child by
  // event instead of holding a reference to a control that re-renders.
  root.addEventListener('idilewa:task-for-child', (event) => {
    focusChild(event.detail?.childId);
  });

  root.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-fts="toggle-list"]');
    if (!toggle) return;
    listOpen = !listOpen;
    paint();
  });

  root.addEventListener('change', (event) => {
    const form = root.querySelector('[data-fts="form"]');
    if (!form || !event.target.closest('[data-fts="form"]')) return;
    if (!['module', 'degree'].includes(event.target.name)) return;
    const draft = draftFor(form.module.value, form.degree.value);
    const title = form.elements.title;
    const notes = form.elements.description;
    const points = form.elements.points;
    // Only refill what the family has not typed over, so a half-written task survives a change of mind.
    if (!title.dataset.touched) title.value = draft.title;
    if (!notes.dataset.touched) notes.value = draft.notes;
    if (!points.dataset.touched) points.value = String(defaultPointsFor(form.module.value, form.degree.value));
  });

  root.addEventListener('input', (event) => {
    userTyped = true;
    if (event.target.name === 'title' || event.target.name === 'description' || event.target.name === 'points') {
      event.target.dataset.touched = 'true';
    }
  });

  root.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-fts="form"]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    const draft = readForm(form);
    if (!draft.childId) {
      setStatus('Add a child first, then set the task.', 'error');
      return;
    }
    if (!draft.title) {
      setStatus('Write what the child should do.', 'error');
      return;
    }
    busy = true;
    const button = form.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.textContent = 'Sending…';
    }
    try {
      const result = await request('POST', { type: 'task', ...draft });
      const delivered = result?.delivery?.emails ? ' The email is on its way.' : '';
      setStatus(result.message || 'Task set.' + delivered, 'success');
      if (typeof onCreated === 'function') onCreated(result, snapshot);
      const refreshed = draftFor(form.module.value, form.degree.value);
      form.elements.title.value = refreshed.title;
      form.elements.description.value = refreshed.notes;
      delete form.elements.title.dataset.touched;
      delete form.elements.description.dataset.touched;
      listOpen = true;
      await refresh();
      paint();
      setStatus((result.message || 'Task set.') + delivered, 'success');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The task could not be saved.', 'error');
    } finally {
      busy = false;
      const live = root.querySelector('button[type="submit"]');
      if (live) {
        live.disabled = false;
        live.textContent = isTutor ? 'Send task' : 'Set task';
      }
    }
  });

  paint();
  void refresh();

  return {
    refresh,
    focusChild,
    getSnapshot: () => snapshot,
  };
}

export function mountFamilyTaskStudio(root, options) {
  if (!root) return null;
  return createFamilyTaskStudio({ ...options, root });
}
