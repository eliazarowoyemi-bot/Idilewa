/**
 * The task library a parent or tutor chooses from. Pure data and pure helpers,
 * so the API validates exactly what the dashboards offer, and both read the
 * same list instead of drifting apart.
 */

export const FAMILY_TASK_MODULES = Object.freeze([
  {
    code: 'speaking',
    label: 'Speaking',
    blurb: 'Say it out loud, in their own voice.',
    starterTitle: 'Greet someone at home in the language',
    notes: 'Record or repeat the greeting three times, then use it with a family member.',
    points: 25,
  },
  {
    code: 'listening',
    label: 'Listening',
    blurb: 'Listen first, then answer.',
    starterTitle: 'Listen to a short clip and name what you heard',
    notes: 'Play the clip twice. Say the words you recognised, then listen once more.',
    points: 20,
  },
  {
    code: 'reading',
    label: 'Reading',
    blurb: 'Read a short passage together.',
    starterTitle: 'Read one page aloud',
    notes: 'Read slowly, then tell someone what the page was about in your own words.',
    points: 20,
  },
  {
    code: 'writing',
    label: 'Writing',
    blurb: 'Put new words on paper.',
    starterTitle: 'Write four sentences about your day',
    notes: 'Use at least three new words. Neat handwriting counts, spelling can come later.',
    points: 30,
  },
  {
    code: 'vocabulary',
    label: 'Vocabulary',
    blurb: 'Collect words and keep them.',
    starterTitle: 'Learn five new words and use them',
    notes: 'Write each word, say it aloud, then use it in one sentence.',
    points: 25,
  },
  {
    code: 'story',
    label: 'Story',
    blurb: 'Stories carry the language.',
    starterTitle: 'Listen to a folk story and retell the ending',
    notes: 'Retell it to someone at home, then write the last line in the language.',
    points: 30,
  },
  {
    code: 'quiz',
    label: 'Quiz',
    blurb: 'A quick check of what stuck.',
    starterTitle: 'Answer ten quick questions',
    notes: 'No pressure: mark the ones that felt hard and bring them to the next lesson.',
    points: 15,
  },
  {
    code: 'culture',
    label: 'Culture',
    blurb: 'Language lives inside culture.',
    starterTitle: 'Find one proverb and explain what it means',
    notes: 'Ask an elder at home for a proverb, then say what it teaches.',
    points: 30,
  },
  {
    code: 'project',
    label: 'Project',
    blurb: 'Make something worth keeping.',
    starterTitle: 'Make a poster of ten words',
    notes: 'Draw or print the words, add the meaning, and put it where the family can see it.',
    points: 40,
  },
  {
    code: 'review',
    label: 'Review',
    blurb: 'Go back over last week.',
    starterTitle: 'Practise last week’s words for ten minutes',
    notes: 'Pick the words that felt shaky and practise only those.',
    points: 20,
  },
  {
    code: 'custom',
    label: 'Something else',
    blurb: 'Write the task yourself.',
    starterTitle: '',
    notes: '',
    points: 20,
  },
]);

/** How much of a stretch the task is. The degree changes framing, not marks. */
export const FAMILY_TASK_DEGREES = Object.freeze([
  {
    code: 'starter',
    label: 'Starter',
    blurb: 'First time with this.',
    points: 15,
  },
  {
    code: 'growing',
    label: 'Growing',
    blurb: 'Some practice already.',
    points: 25,
  },
  {
    code: 'confident',
    label: 'Confident',
    blurb: 'Can do most of it alone.',
    points: 35,
  },
  {
    code: 'stretch',
    label: 'Stretch',
    blurb: 'A real challenge.',
    points: 50,
  },
]);

export const DEFAULT_TASK_MODULE = 'custom';
export const DEFAULT_TASK_DEGREE = 'growing';
export const MAX_TASK_TITLE_LENGTH = 120;
export const MAX_TASK_NOTES_LENGTH = 500;

const MODULES_BY_CODE = new Map(FAMILY_TASK_MODULES.map((entry) => [entry.code, entry]));
const DEGREES_BY_CODE = new Map(FAMILY_TASK_DEGREES.map((entry) => [entry.code, entry]));
const MODULE_LABELS = new Map(FAMILY_TASK_MODULES.map((entry) => [entry.label.toLowerCase(), entry]));
const DEGREE_LABELS = new Map(FAMILY_TASK_DEGREES.map((entry) => [entry.label.toLowerCase(), entry]));

const TITLE_SEPARATOR = '\u00b7';
const TITLE_DASH = '\u2014';

export function taskModule(code) {
  return MODULES_BY_CODE.get(String(code || '').trim().toLowerCase()) || MODULES_BY_CODE.get(DEFAULT_TASK_MODULE);
}

export function taskDegree(code) {
  return DEGREES_BY_CODE.get(String(code || '').trim().toLowerCase()) || DEGREES_BY_CODE.get(DEFAULT_TASK_DEGREE);
}

export function isKnownTaskModule(code) {
  return MODULES_BY_CODE.has(String(code || '').trim().toLowerCase());
}

export function isKnownTaskDegree(code) {
  return DEGREES_BY_CODE.has(String(code || '').trim().toLowerCase());
}

/** Parents and tutors say a degree once and get a sensible points default back. */
export function defaultPointsFor(moduleCode, degreeCode) {
  const module = taskModule(moduleCode);
  const degree = taskDegree(degreeCode);
  if (module.code === 'custom') return degree.points + 5 > 50 ? 50 : degree.points + 5;
  const blended = Math.round((module.points + degree.points) / 2);
  return Math.min(500, Math.max(0, blended));
}

/**
 * The title carries the module and the degree so the learner's list reads like a
 * plan, while the note underneath stays in the parent's own words.
 */
export function composeTaskTitle({ moduleCode, degreeCode, title = '' }) {
  const module = taskModule(moduleCode);
  const degree = taskDegree(degreeCode);
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  const inner = clean || module.starterTitle;
  const label = `${module.label} ${TITLE_SEPARATOR} ${degree.label}`;
  if (!inner) return label;
  const prefix = `${label} ${TITLE_DASH} `;
  const room = Math.max(1, MAX_TASK_TITLE_LENGTH - prefix.length);
  return prefix + inner.slice(0, room);
}

/**
 * Reads the module and degree back out of a stored title. A title typed before
 * the library existed simply comes back as a custom task at the default degree.
 */
export function parseTaskTitle(title) {
  const value = String(title || '').trim();
  const pattern = new RegExp(
    `^([^${TITLE_SEPARATOR}]+)\\s*${TITLE_SEPARATOR}\\s*([^${TITLE_DASH}]+?)\\s*${TITLE_DASH}\\s*(.*)$`,
  );
  const match = value.match(pattern);
  if (match) {
    const module = MODULE_LABELS.get(match[1].trim().toLowerCase());
    const degree = DEGREE_LABELS.get(match[2].trim().toLowerCase());
    if (module && degree) {
      return { moduleCode: module.code, degreeCode: degree.code, title: match[3].trim() || module.starterTitle };
    }
  }
  return { moduleCode: DEFAULT_TASK_MODULE, degreeCode: DEFAULT_TASK_DEGREE, title: value };
}

/** Adds the human labels the dashboards print next to a stored task. */
export function describeTask(title) {
  const parsed = parseTaskTitle(title);
  return {
    ...parsed,
    moduleLabel: taskModule(parsed.moduleCode).label,
    degreeLabel: taskDegree(parsed.degreeCode).label,
  };
}

/** The starting draft the composer opens with, so nobody faces an empty form. */
export function draftFor(moduleCode, degreeCode) {
  const module = taskModule(moduleCode);
  const degree = taskDegree(degreeCode);
  return {
    moduleCode: module.code,
    degreeCode: degree.code,
    title: module.starterTitle,
    notes: module.notes,
    points: defaultPointsFor(module.code, degree.code),
  };
}


export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function formatDueDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function taskStatusLabel(status) {
  switch (String(status || '')) {
    case 'in_progress': return 'In progress';
    case 'submitted': return 'Sent for checking';
    case 'completed': return 'Done';
    default: return 'Waiting';
  }
}

/** A row in the "recent tasks" list, shared by both dashboards. */
export function renderTaskRow(task = {}) {
  const parsed = describeTask(task.title);
  const moduleLabel = task.module_label || taskModule(task.module_code || parsed.moduleCode).label;
  const degreeLabel = task.degree_label || taskDegree(task.degree_code || parsed.degreeCode).label;
  const due = formatDueDate(task.due_at);
  const activity = task.activity || parsed.title;
  return `<li class="fts-task">
    <div class="fts-task-head">
      <strong>${esc(activity)}</strong>
      <span class="fts-chip">${esc(taskStatusLabel(task.status))}</span>
    </div>
    <p class="fts-task-meta">${esc(task.child_name || 'Learner')} · ${esc(moduleLabel)} · ${esc(degreeLabel)}${due ? ` · due ${esc(due)}` : ''} · ${Number(task.points) || 0} points</p>
  </li>`;
}
