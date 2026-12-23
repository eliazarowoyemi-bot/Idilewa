import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const educator = await readFile(new URL('../src/server/dashboardEducator.js', import.meta.url), 'utf8');
const tutorUi = await readFile(new URL('../src/tutorWorkspace.js', import.meta.url), 'utf8');

test('stage 8: the tutor inbox only shows guardian-approved messages', () => {
  assert.match(educator, /from\('tutor_messages'\)/);
  assert.match(educator, /\.eq\('educator_id', profile\.id\)\s*\n\s*\.eq\('status', 'sent'\)/);
  assert.match(educator, /messagesAvailable/);
  assert.match(educator, /Your messages could not be loaded\./);
});

test('stage 8: inbox messages carry the learner name, topic and body', () => {
  assert.match(educator, /learner: learnerNames\.get\(row\.learner_id\)/);
  assert.match(educator, /topic: row\.topic/);
  assert.match(educator, /body: row\.body/);
});

test('stage 8: the tutor workspace renders the inbox instead of a placeholder', () => {
  assert.match(tutorUi, /Messages: messagesPage/);
  assert.match(tutorUi, /Every message here has already passed the guardian gate for child learners/);
  assert.match(tutorUi, /Messages learners send you appear here once a guardian approves them/);
  assert.match(tutorUi, /Messaging is not open yet/);
});
