import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mapFeedback, normalizeFeedback } from '../src/server/lessonFeedback.js';

const educator = await readFile(new URL('../src/server/dashboardEducator.js', import.meta.url), 'utf8');
const learner = await readFile(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
const tutorUi = await readFile(new URL('../src/tutorWorkspace.js', import.meta.url), 'utf8');
const learnerUi = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261218140000_lesson_feedback.sql', import.meta.url), 'utf8');

test('stage 12: feedback needs a note about how the lesson went', () => {
  const bad = normalizeFeedback({ attendance: 'maybe', summary: ' ', homeworkTitle: 'Practise tones' });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['attendance', 'homeworkBody', 'summary']);
});

test('stage 12: a complete record normalises for storage', () => {
  const good = normalizeFeedback({
    attendance: 'Late',
    summary: '  Good progress on tones.  ',
    nextSteps: ' Revise greetings. ',
    homeworkTitle: ' Tone drill ',
    homeworkBody: ' Practise the three tones aloud. ',
    homeworkDue: '2026-12-24',
  });
  assert.equal(good.ok, true);
  assert.deepEqual(good.value, {
    attendance: 'late',
    summary: 'Good progress on tones.',
    nextSteps: 'Revise greetings.',
    homeworkTitle: 'Tone drill',
    homeworkBody: 'Practise the three tones aloud.',
    homeworkDue: '2026-12-24',
  });
});

test('stage 12: an impossible due date is refused', () => {
  const bad = normalizeFeedback({ summary: 'Fine', homeworkDue: 'not-a-date' });
  assert.match(bad.errors.homeworkDue, /valid due date/);
  const empty = normalizeFeedback({ summary: 'Fine' });
  assert.equal(empty.ok, true);
  assert.equal(empty.value.homeworkDue, null);
});

test('stage 12: stored feedback maps to the learner view', () => {
  const mapped = mapFeedback({
    id: 'f1', meeting_id: 'm1', attendance: 'attended', summary: 'Great lesson.',
    next_steps: '', homework_title: '', homework_body: '', homework_due: null, created_at: '2026-12-20T10:00:00.000Z',
  });
  assert.equal(mapped.hasHomework, false);
  assert.equal(mapped.nextSteps, '');
  assert.equal(mapFeedback({ id: 'f2', meeting_id: 'm2', summary: 'x', homework_body: 'Read page 4' }).hasHomework, true);
});

test('stage 12: only the tutor who taught the lesson can record it', () => {
  assert.match(educator, /action === 'submit-feedback'/);
  assert.match(educator, /\.eq\('educator_id', profile\.id\)/);
  assert.match(educator, /That lesson is not one of yours\./);
  assert.match(educator, /Feedback opens once the lesson has started\./);
  assert.match(educator, /onConflict: 'meeting_id'/);
});

test('stage 12: the learner dashboard shows feedback and homework', () => {
  assert.match(learner, /from\('lesson_feedback'\)/);
  assert.match(learner, /const homework = feedback\.filter\(\(row\) => row\.hasHomework\)/);
  assert.match(learner, /feedbackAvailable/);
  assert.match(learnerUi, /homework: homeworkPage/);
  assert.match(learnerUi, /Stage 12 · Complete a lesson/);
});

test('stage 12: the tutor records feedback and homework from their workspace', () => {
  assert.match(tutorUi, /Homework: homeworkPage/);
  assert.match(tutorUi, /id="feedbackForm"/);
  assert.match(tutorUi, /action: 'submit-feedback'/);
  assert.match(tutorUi, /Lesson feedback is not open yet/);
  assert.match(tutorUi, /mountFamilyTaskStudio/, 'homework is set from the same page');
});

test('stage 12: one record per meeting, service role only', () => {
  assert.match(migration, /meeting_id UUID NOT NULL UNIQUE/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON public\.lesson_feedback FROM anon, authenticated/);
});
