import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  mapMessage,
  MESSAGE_TEMPLATES,
  MESSAGE_TOPICS,
  messageStatusFor,
  normalizeMessage,
} from '../src/server/tutorMessages.js';

const dashboard = await readFile(new URL('../src/server/dashboardChild.js', import.meta.url), 'utf8');
const decision = await readFile(new URL('../src/server/guardianConnectionDecision.js', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../src/learnerWorkspace.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261218130000_tutor_messages.sql', import.meta.url), 'utf8');

test('stage 8: children message through the guardian, adults message directly', () => {
  assert.equal(messageStatusFor('child'), 'pending_guardian');
  assert.equal(messageStatusFor('adult'), 'sent');
});

test('stage 8: a message needs a real topic and a real sentence', () => {
  const bad = normalizeMessage({ topic: 'gossip', body: 'hi' });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['body', 'topic']);

  const good = normalizeMessage({ topic: 'Availability', body: '  Which evenings are free this week?  ' });
  assert.equal(good.ok, true);
  assert.equal(good.value.topic, 'availability');
  assert.equal(good.value.body, 'Which evenings are free this week?');
});

test('stage 8: the prewritten messages stay professional and on topic', () => {
  assert.ok(MESSAGE_TEMPLATES.length >= 3);
  for (const template of MESSAGE_TEMPLATES) {
    assert.ok(Object.hasOwn(MESSAGE_TOPICS, template.topic), `${template.topic} must be a real topic`);
    assert.ok(template.body.length >= 10);
    assert.doesNotMatch(template.body, /!{2,}|\bpls\b|\bu\b/i);
  }
});

test('stage 8: messages map to a tutor name and a guardian flag', () => {
  const tutors = new Map([['t1', { name: 'Adéọlá' }]]);
  const message = mapMessage({
    id: 'm1', educator_id: 't1', topic: 'objectives', body: 'Hello there, my goals are…', status: 'pending_guardian', created_at: '2026-12-20T09:00:00.000Z',
  }, tutors);
  assert.equal(message.tutorName, 'Adéọlá');
  assert.equal(message.topicLabel, 'Learning objectives');
  assert.equal(message.awaitingGuardian, true);
  assert.equal(mapMessage({ educator_id: 'x', status: 'sent' }).tutorName, 'Your tutor');
});

test('stage 8: the endpoint only messages approved tutors and degrades without the table', () => {
  assert.match(dashboard, /body\.action === 'send-message'/);
  assert.match(dashboard, /You can message approved tutors only\./);
  assert.match(dashboard, /Tutor messaging is not switched on yet/);
  assert.match(dashboard, /messagesAvailable/);
});

test('stage 8: a child message emails the guardian before the tutor reads it', () => {
  assert.match(dashboard, /Your tutor cannot read this until you approve it/);
  assert.match(dashboard, /A parent or guardian must link your account before you can message a tutor\./);
});

test('stage 8: the guardian link sends or declines the message', () => {
  assert.match(decision, /from\('tutor_messages'\)/);
  assert.match(decision, /kind: 'message'/);
  assert.match(decision, /status: 'sent', guardian_approved_at/);
  assert.match(decision, /This message has already been decided\./);
});

test('stage 8: the workspace offers templates and the guardian wording', () => {
  assert.match(workspace, /messages: messagesPage/);
  assert.match(workspace, /'use-template'/);
  assert.match(workspace, /Your guardian reads every message before your tutor does/);
  assert.match(workspace, /Waiting For Your Guardian/);
});

test('stage 8: the migration gates the table to the service role', () => {
  assert.match(migration, /status IN \('pending_guardian', 'sent', 'declined'\)/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON public\.tutor_messages FROM anon, authenticated/);
});
