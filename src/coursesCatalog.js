/**
 * The discovery catalogue behind /courses. One list of learning experiences,
 * grouped by category so the page renders a section per category.
 */

export const COURSE_CATEGORIES = Object.freeze([
  'African Languages',
  'Mathematics',
  'Other Languages',
  'Explore More Learning',
]);

export const COURSE_CATEGORY_TABS = Object.freeze(['All', ...COURSE_CATEGORIES]);

export const COURSE_CATEGORY_SUBTITLES = Object.freeze({
  'African Languages': 'Discover our four core languages and live programmes.',
  Mathematics: 'Strengthen numeracy, reasoning and problem-solving.',
  'Other Languages': 'Explore additional languages available through tutors.',
  'Explore More Learning': 'Discover literacy, heritage and reasoning experiences.',
});

export const COURSE_FORMATS = Object.freeze(['All', 'Self-paced', 'Live classes', 'Tutor-led']);

export const COURSE_AUDIENCES = Object.freeze(['All', 'Children', 'Adults']);

export const COURSE_FORMAT_LABELS = Object.freeze({
  All: 'All formats',
  'Self-paced': 'Self-paced',
  'Live classes': 'Live classes',
  'Tutor-led': 'Tutor-led',
});

export const COURSE_AUDIENCE_LABELS = Object.freeze({
  All: 'Everyone',
  Children: 'Children',
  Adults: 'Adults',
});

export const COURSES = Object.freeze([
  {
    id: 'yoruba',
    title: 'Yorùbá',
    category: 'African Languages',
    symbol: 'Ẹ̀',
    colour: 'forest',
    description: 'Build confidence in speaking, reading and understanding Yorùbá.',
    format: 'Self-paced',
    audiences: ['Children', 'Adults'],
    outcomes: ['Everyday vocabulary and greetings', 'Reading and listening practice', 'Speaking and pronunciation'],
  },
  {
    id: 'igbo',
    title: 'Igbo',
    category: 'African Languages',
    symbol: 'Nn',
    colour: 'gold',
    description: 'Learn everyday expressions, vocabulary and Igbo culture.',
    format: 'Self-paced',
    audiences: ['Children', 'Adults'],
    outcomes: ['Everyday expressions', 'Reading and comprehension', 'Language confidence'],
  },
  {
    id: 'hausa',
    title: 'Hausa',
    category: 'African Languages',
    symbol: 'S',
    colour: 'rust',
    description: 'Explore everyday communication, pronunciation and literacy.',
    format: 'Self-paced',
    audiences: ['Children', 'Adults'],
    outcomes: ['Vocabulary and greetings', 'Communication skills', 'Listening and reading'],
  },
  {
    id: 'kiswahili',
    title: 'Kiswahili',
    category: 'African Languages',
    symbol: 'K',
    colour: 'teal',
    description: 'Learn to communicate through practical Kiswahili lessons.',
    format: 'Self-paced',
    audiences: ['Children', 'Adults'],
    outcomes: ['Everyday vocabulary', 'Conversation practice', 'Reading and listening'],
  },
  {
    id: 'yoruba-live',
    title: 'Global Yorùbá Kids Academy',
    category: 'African Languages',
    symbol: 'Ẹ',
    colour: 'forest',
    description: 'Interactive tutor-led language and cultural learning for children.',
    format: 'Live classes',
    audiences: ['Children'],
    outcomes: ['Speaking and confidence', 'Reading and pronunciation', 'Cultural understanding'],
  },
  {
    id: 'maths-champions',
    title: 'Mathematics Champions',
    category: 'Mathematics',
    symbol: '+×',
    colour: 'teal',
    description: 'Practise arithmetic, numeracy, reasoning and problem-solving.',
    format: 'Self-paced',
    audiences: ['Children'],
    outcomes: ['Number skills', 'Mathematical reasoning', 'Problem-solving'],
  },
  {
    id: 'maths-live',
    title: 'Global Mathematics Kids Academy',
    category: 'Mathematics',
    symbol: '∑',
    colour: 'forest',
    description: 'Weekly live maths lessons for ages 5–16, with personalised support options.',
    format: 'Live classes',
    audiences: ['Children'],
    age: '5–16',
    duration: '60 minutes weekly; 8 or 12 lessons',
    outcomes: ['Numeracy and confidence', 'Reasoning and problem-solving', 'Curriculum-aligned support'],
    note: 'Small-group, combined and personalised one-to-one options. Final pricing and class availability are confirmed during registration.',
  },
  {
    id: 'arabic',
    title: 'Arabic',
    category: 'Other Languages',
    symbol: 'ع',
    colour: 'gold',
    description: 'Discover Arabic language learning with a tutor.',
    format: 'Tutor-led',
    audiences: [],
    outcomes: ['Guided vocabulary', 'Speaking and listening', 'Personalised tutor support'],
  },
  {
    id: 'reading',
    title: 'Reading & Comprehension',
    category: 'Explore More Learning',
    symbol: 'Aa',
    colour: 'gold',
    description: 'Develop reading skills, vocabulary and understanding.',
    format: 'Self-paced',
    audiences: ['Children'],
    outcomes: ['Reading fluency', 'Vocabulary', 'Comprehension'],
  },
  {
    id: 'heritage',
    title: 'African Heritage Library',
    category: 'Explore More Learning',
    symbol: 'H',
    colour: 'forest',
    description: 'Discover African stories, traditions and cultural knowledge.',
    format: 'Self-paced',
    audiences: [],
    outcomes: ['Cultural knowledge', 'Reading discovery', 'Heritage exploration'],
  },
  {
    id: 'riddles',
    title: 'Riddle Champions',
    category: 'Explore More Learning',
    symbol: '?',
    colour: 'rust',
    description: 'Challenge your thinking through riddles and logic puzzles.',
    format: 'Self-paced',
    audiences: ['Children'],
    outcomes: ['Logical reasoning', 'Critical thinking', 'Problem-solving'],
  },
]);

/** Folds case and diacritics so `yoruba` finds `Yorùbá`. */
export function foldCourseText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * Filters the catalogue. An unknown category, format or audience falls back to
 * everything rather than showing an empty page.
 */
export function filterCourses({ query = '', category = 'All', format = 'All', audience = 'All' } = {}) {
  const needle = foldCourseText(query);
  const categoryId = COURSE_CATEGORIES.includes(category) ? category : 'All';
  const formatId = COURSE_FORMATS.includes(format) ? format : 'All';
  const audienceId = COURSE_AUDIENCES.includes(audience) ? audience : 'All';
  return COURSES.filter((course) => {
    if (categoryId !== 'All' && course.category !== categoryId) return false;
    if (formatId !== 'All' && course.format !== formatId) return false;
    if (audienceId !== 'All' && !course.audiences.includes(audienceId)) return false;
    if (!needle) return true;
    const haystack = foldCourseText([course.title, course.category, course.description, course.format].join(' '));
    return haystack.includes(needle);
  });
}

/** Groups the filtered programmes in catalogue order, dropping empty categories. */
export function groupCourses(courses) {
  return COURSE_CATEGORIES
    .map((category) => ({
      category,
      subtitle: COURSE_CATEGORY_SUBTITLES[category],
      courses: courses.filter((course) => course.category === category),
    }))
    .filter((group) => group.courses.length > 0);
}

export function courseCountLabel(count) {
  return `${count} learning ${count === 1 ? 'experience' : 'experiences'} in the catalogue`;
}
