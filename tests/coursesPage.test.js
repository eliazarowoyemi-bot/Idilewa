import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  COURSES,
  COURSE_AUDIENCES,
  COURSE_FORMATS,
  COURSE_SUBJECTS,
  countCourses,
  courseCountLabel,
  filterCourses,
  foldCourseText,
  groupCourses,
} from '../src/coursesCatalog.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('every programme points at a real subject, format, audience and page', () => {
  const subjectIds = new Set(COURSE_SUBJECTS.map((subject) => subject.id));
  const formatIds = new Set(COURSE_FORMATS.map((format) => format.id));
  const audienceIds = new Set(COURSE_AUDIENCES.map((audience) => audience.id));

  assert.ok(COURSES.length >= 2);
  const seen = new Set();
  for (const course of COURSES) {
    assert.ok(subjectIds.has(course.subject), `${course.id} has a known subject`);
    assert.ok(formatIds.has(course.format), `${course.id} has a known format`);
    assert.ok(course.audiences.length > 0, `${course.id} names an audience`);
    for (const audience of course.audiences) {
      assert.ok(audienceIds.has(audience), `${course.id} audience ${audience} is known`);
    }
    assert.match(course.href, /^\//, `${course.id} links inside the site`);
    assert.ok(course.glyph.trim().length > 0, `${course.id} carries a glyph`);
    assert.ok(course.summary.trim().length > 20, `${course.id} explains itself`);
    assert.equal(seen.has(course.id), false, `${course.id} is unique`);
    seen.add(course.id);
  }
});

test('the catalogue filters by subject, format, audience and search', () => {
  assert.equal(countCourses(filterCourses({ subject: 'mathematics' })), 1);
  assert.equal(filterCourses({ subject: 'mathematics' })[0].id, 'global-mathematics-kids-academy');
  assert.equal(countCourses(filterCourses({ subject: 'african-languages' })), 1);
  assert.equal(countCourses(filterCourses({ format: 'live' })), COURSES.length);
  assert.equal(countCourses(filterCourses({ format: 'self-paced' })), 0);
  assert.equal(countCourses(filterCourses({ audience: 'children' })), COURSES.length);
  assert.equal(countCourses(filterCourses({ audience: 'adults' })), 0);
  assert.equal(countCourses(filterCourses({})), COURSES.length);
});

test('search ignores the diacritics a parent is unlikely to type', () => {
  assert.equal(foldCourseText('Yorùbá'), 'yoruba');
  const found = filterCourses({ query: 'yoruba' });
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 'global-yoruba-kids-academy');
  assert.equal(filterCourses({ query: '  MATHS ' }).length, 1);
  assert.equal(filterCourses({ query: 'arabic' }).length, 0);
});

test('an unknown subject falls back to the whole catalogue', () => {
  assert.equal(countCourses(filterCourses({ subject: 'physics' })), COURSES.length);
  assert.equal(countCourses(filterCourses({ subject: 'all' })), COURSES.length);
});

test('groups follow the subject order and drop the subjects with nothing in them', () => {
  const groups = groupCourses(COURSES);
  assert.deepEqual(groups.map((group) => group.subject.id), ['african-languages', 'mathematics']);
  assert.deepEqual(groupCourses(filterCourses({ subject: 'mathematics' })).map((group) => group.subject.id), ['mathematics']);
});

test('the count reads like a sentence in both directions', () => {
  assert.equal(courseCountLabel(1), '1 learning experience in the catalogue');
  assert.equal(courseCountLabel(2), '2 learning experiences in the catalogue');
  assert.equal(courseCountLabel(0), '0 learning experiences in the catalogue');
});

test('the page ships the reference layout, filters and live count', async () => {
  const html = await read('courses.html');
  assert.match(html, /<link rel="stylesheet" href="\/styles\/courses\.css">/);
  assert.match(html, /<script type="module" src="\/src\/coursesPage\.js"><\/script>/);
  assert.match(html, /<h1 id="coursesHeroTitle">Discover what you can learn\.<\/h1>/);
  assert.match(html, /Explore Courses/);
  assert.match(html, /Explore live classes/);
  assert.match(html, /<h2 id="coursesFindTitle">Find your next learning adventure<\/h2>/);
  for (const id of ['coursesQuery', 'coursesFormat', 'coursesAudience', 'coursesChips', 'coursesCount', 'coursesGroups', 'coursesEmpty']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} is present`);
  }
  assert.match(html, /id="coursesCount" role="status" aria-live="polite"/);
  assert.match(html, /<label for="coursesQuery">Search courses<\/label>/);
  assert.match(html, /placeholder="e\.g\. Arabic or mathematics"/);
  // The owner's casing rule: no shouting with text-transform.
  assert.doesNotMatch(html, /text-transform:\s*uppercase/i);
});

test('the page paints the reference palette from the design tokens', async () => {
  const css = await read('styles/courses.css');
  assert.match(css, /--c-forest: var\(--id-forest/);
  assert.match(css, /--c-cream: var\(--id-surface-canvas/);
  assert.match(css, /\.courses-hero \{[^}]*background: var\(--c-forest\)/s);
  assert.match(css, /\.courses-chip\.is-selected \{[^}]*background: var\(--c-forest\)/s);
  assert.match(css, /\.courses-grid \{[^}]*auto-fill/s);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /prefers-reduced-motion/);
});

test('the page is built, served and reachable from the app', async () => {
  const config = await read('vite.config.js');
  assert.match(config, /'safeguarding', 'courses',/);

  const { standalonePages } = await import('../src/standaloneAppRoutes.js');
  assert.equal(standalonePages.has('courses'), true);

  const shell = await read('src/homeAppShell.js');
  assert.match(shell, /<a class="p1-more-card" href="\/courses">/);
  assert.match(shell, /<strong>Courses<\/strong><span>Explore programmes<\/span>/);

  const journey = await read('journey.html');
  assert.match(journey, /<a href="\/courses">Courses<\/a>/);
});
