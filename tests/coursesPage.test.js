import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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
  foldCourseText,
  groupCourses,
} from '../src/coursesCatalog.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('every learning experience points at a real category, format and audience', () => {
  const formatIds = new Set(COURSE_FORMATS);
  const audienceIds = new Set(COURSE_AUDIENCES);

  assert.equal(COURSES.length, 11);
  const seen = new Set();
  for (const course of COURSES) {
    assert.ok(COURSE_CATEGORIES.includes(course.category), `${course.id} has a known category`);
    assert.ok(formatIds.has(course.format), `${course.id} has a known format`);
    for (const audience of course.audiences) {
      assert.ok(audienceIds.has(audience), `${course.id} audience ${audience} is known`);
    }
    assert.ok(course.symbol.trim().length > 0, `${course.id} carries a symbol`);
    assert.ok(course.description.trim().length > 20, `${course.id} explains itself`);
    assert.ok(course.outcomes.length >= 3, `${course.id} lists what a learner will learn`);
    assert.equal(seen.has(course.id), false, `${course.id} is unique`);
    seen.add(course.id);
  }
});

test('the catalogue filters by category, format, audience and search', () => {
  assert.equal(filterCourses({ category: 'African Languages' }).length, 5);
  assert.equal(filterCourses({ category: 'Mathematics' }).length, 2);
  assert.equal(filterCourses({ category: 'Other Languages' }).length, 1);
  assert.equal(filterCourses({ category: 'Explore More Learning' }).length, 3);
  assert.equal(filterCourses({ format: 'Live classes' }).length, 2);
  assert.equal(filterCourses({ format: 'Tutor-led' }).length, 1);
  assert.equal(filterCourses({ format: 'Self-paced' }).length, 8);
  assert.equal(filterCourses({ audience: 'Children' }).length, 9);
  assert.equal(filterCourses({ audience: 'Adults' }).length, 4);
  assert.equal(filterCourses({}).length, COURSES.length);
});

test('search ignores case and diacritics', () => {
  assert.equal(foldCourseText('Yorùbá'), 'yoruba');
  assert.equal(filterCourses({ query: 'yoruba' }).length, 2);
  assert.equal(filterCourses({ query: '  MATHS ' }).length, 1);
  assert.deepEqual(filterCourses({ query: 'arabic' }).map((course) => course.id), ['arabic']);
});

test('an unknown category, format or audience falls back to the whole catalogue', () => {
  assert.equal(filterCourses({ category: 'Physics' }).length, COURSES.length);
  assert.equal(filterCourses({ format: 'Recorded' }).length, COURSES.length);
  assert.equal(filterCourses({ audience: 'Families' }).length, COURSES.length);
  assert.equal(filterCourses({ category: 'All', format: 'All', audience: 'All' }).length, COURSES.length);
});

test('groups follow category order and drop the empty ones', () => {
  assert.deepEqual(groupCourses(COURSES).map((group) => group.category), COURSE_CATEGORIES);
  assert.deepEqual(groupCourses(filterCourses({ category: 'Mathematics' })).map((group) => group.category), ['Mathematics']);
});

test('the count reads like a sentence in both directions', () => {
  assert.equal(courseCountLabel(1), '1 learning experience in the catalogue');
  assert.equal(courseCountLabel(11), '11 learning experiences in the catalogue');
  assert.equal(courseCountLabel(0), '0 learning experiences in the catalogue');
  assert.equal(COURSE_CATEGORY_TABS[0], 'All');
  assert.equal(COURSE_FORMAT_LABELS.All, 'All formats');
  assert.equal(COURSE_AUDIENCE_LABELS.All, 'Everyone');
});

test('the page ships the discovery layout, filters and detail dialog', async () => {
  const html = await read('courses.html');
  assert.match(html, /<link rel="stylesheet" href="\/styles\/courses\.css">/);
  assert.match(html, /<script type="module" src="\/src\/coursesPage\.js"><\/script>/);
  assert.match(html, /<title>Explore courses \| Ìdíléwa<\/title>/);
  assert.match(html, /<h1>Discover what you can learn\.<\/h1>/);
  assert.match(html, /data-mode="Live classes"/);
  assert.match(html, /data-mode="Tutor-led"/);
  assert.match(html, /data-category="Explore More Learning"/);
  assert.match(html, /<header class="idch" data-idch>/, 'the shared header replaces the old nav row');
  assert.doesNotMatch(html, /class="nav-links"/);
  for (const id of ['catalogue', 'search', 'format', 'audience', 'tabs', 'results', 'course-list', 'details', 'detail-body']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} is present`);
  }
  assert.equal(html.includes('Private design preview'), false);
  assert.doesNotMatch(html, /text-transform:\s*uppercase/i);
});

test('the stylesheet carries the V1.1 palette, breakpoints and reduced motion', async () => {
  const css = await read('styles/courses.css');
  assert.match(css, /--green: #124f37/);
  assert.match(css, /--cream: #f8f7f0/);
  assert.match(css, /\.cards \{[\s\S]*?grid-template-columns: repeat\(auto-fill, minmax\(300px, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 960px\)/);
  assert.match(css, /@media \(max-width: 650px\)/);
  assert.match(css, /@media \(max-width: 350px\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /text-transform:\s*uppercase/i);
});

test('the page is built, served and reachable from the app', async () => {
  const config = await read('vite.config.js');
  assert.match(config, /'safeguarding', 'courses',/);

  const { standalonePages } = await import('../src/standaloneAppRoutes.js');
  assert.equal(standalonePages.has('courses'), true);

  const shell = await read('src/homeAppShell.js');
  assert.match(shell, /<a class="p1-more-card" href="\/courses">/);

  const journey = await read('journey.html');
  assert.match(journey, /<a href="\/courses">Courses<\/a>/);
});
