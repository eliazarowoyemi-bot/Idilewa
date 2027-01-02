/**
 * The course catalogue behind /courses. One list of programmes, grouped by
 * subject so the page can render a section per subject without repeating the
 * copy. A programme is live classes unless it says otherwise, because every
 * programme Idilewa sells today is tutor-led.
 */

export const COURSE_SUBJECTS = Object.freeze([
  {
    id: 'african-languages',
    label: 'African Languages',
    blurb: 'Discover our four core languages and live programmes.',
  },
  {
    id: 'mathematics',
    label: 'Mathematics',
    blurb: 'Strengthen numeracy, reasoning and problem-solving.',
  },
  {
    id: 'other-languages',
    label: 'Other Languages',
    blurb: 'Arabic, French and the wider world of language.',
  },
  {
    id: 'explore-more-learning',
    label: 'Explore More Learning',
    blurb: 'Heritage, stories and creativity from the Ìdíléwa library.',
  },
]);

export const COURSE_SUBJECT_LABELS = Object.freeze(
  Object.fromEntries(COURSE_SUBJECTS.map((subject) => [subject.id, subject.label])),
);

export const COURSE_FORMATS = Object.freeze([
  { id: 'all', label: 'All formats' },
  { id: 'live', label: 'Live classes' },
  { id: 'self-paced', label: 'Self-paced' },
]);

export const COURSE_AUDIENCES = Object.freeze([
  { id: 'everyone', label: 'Everyone' },
  { id: 'children', label: 'Children' },
  { id: 'adults', label: 'Adults' },
  { id: 'families', label: 'Families' },
]);

export const COURSE_FORMAT_LABELS = Object.freeze(
  Object.fromEntries(COURSE_FORMATS.map((format) => [format.id, format.label])),
);

export const COURSES = Object.freeze([
  {
    id: 'global-yoruba-kids-academy',
    subject: 'african-languages',
    title: 'Global Yorùbá Kids Academy',
    glyph: 'Ẹ',
    summary: 'Interactive tutor-led language and cultural learning for children.',
    format: 'live',
    audiences: ['children', 'families'],
    href: '/?view=academy',
    words: ['yoruba', 'yorùbá', 'language', 'kids', 'children', 'culture', 'heritage'],
  },
  {
    id: 'global-mathematics-kids-academy',
    subject: 'mathematics',
    title: 'Global Mathematics Kids Academy',
    glyph: 'Σ',
    summary: 'Weekly live mathematics coaching that builds fluency and confidence.',
    format: 'live',
    audiences: ['children', 'families'],
    href: '/mathematics-champions.html',
    words: ['mathematics', 'maths', 'numeracy', 'reasoning', 'problem', 'solving'],
  },
]);

/** Normalises a search box value once so the filter and the words agree. */
export function foldCourseText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Filters the catalogue. An unknown subject falls back to every subject rather
 * than showing nothing, so a stale link still lands on the full list.
 */
export function filterCourses({ query = '', subject = 'all', format = 'all', audience = 'everyone' } = {}) {
  const needle = foldCourseText(query);
  const subjectId = COURSE_SUBJECTS.some((entry) => entry.id === subject) ? subject : 'all';
  const formatId = COURSE_FORMATS.some((entry) => entry.id === format) ? format : 'all';
  const audienceId = COURSE_AUDIENCES.some((entry) => entry.id === audience) ? audience : 'everyone';
  return COURSES.filter((course) => {
    if (subjectId !== 'all' && course.subject !== subjectId) return false;
    if (formatId !== 'all' && course.format !== formatId) return false;
    if (audienceId !== 'everyone' && !course.audiences.includes(audienceId)) return false;
    if (!needle) return true;
    const haystack = [course.title, course.summary, COURSE_SUBJECT_LABELS[course.subject], ...course.words]
      .map(foldCourseText)
      .join(' ');
    return haystack.includes(needle);
  });
}

/** Groups the filtered programmes in catalogue order, dropping empty subjects. */
export function groupCourses(courses) {
  return COURSE_SUBJECTS
    .map((subject) => ({
      subject,
      courses: courses.filter((course) => course.subject === subject.id),
    }))
    .filter((group) => group.courses.length > 0);
}

export function countCourses(courses) {
  return courses.length;
}

export function courseCountLabel(count) {
  return `${count} learning ${count === 1 ? 'experience' : 'experiences'} in the catalogue`;
}
