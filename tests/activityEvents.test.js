import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIVITY_EVENT_TYPES,
  buildActivityEvent,
  hashActivityAddress,
  isClientEventAllowed,
  pickClientMetadata,
  recordActivityEvent,
  recordRecentSignIn,
} from '../src/server/activityEvents.js';
import { EVENT_TYPES as ADMIN_EVENT_TYPES } from '../admin/server/constants.js';

test('the public and admin event vocabularies stay identical', () => {
  assert.deepEqual([...ACTIVITY_EVENT_TYPES].sort(), [...ADMIN_EVENT_TYPES].sort());
  assert.equal(new Set(ACTIVITY_EVENT_TYPES).size, ACTIVITY_EVENT_TYPES.length);
});

test('the required sign-in, dashboard, learning, Zoom and payment events exist', () => {
  for (const eventType of [
    'auth.signin',
    'auth.signout',
    'child.dashboard_view',
    'parent.dashboard_view',
    'tutor.dashboard_view',
    'learning.lesson_completed',
    'tutoring.lesson_created',
    'tutoring.lesson_started',
    'tutoring.lesson_ended',
    'payment.checkout_started',
    'payment.succeeded',
    'payment.failed',
  ]) {
    assert.ok(ACTIVITY_EVENT_TYPES.includes(eventType), `${eventType} should be recorded`);
  }
});

test('client metadata is a short allow-list and never carries secrets or contact details', () => {
  const metadata = pickClientMetadata({
    lessonId: 'yoruba-greetings',
    lessonType: 'lesson',
    language: 'yoruba',
    level: 'beginner',
    email: 'learner@example.com',
    password: 'not-allowed',
    joinUrl: 'https://zoom.example/secret',
    transcript: 'private speech',
    nested: { token: 'not-allowed', lessonId: 'nested-id' },
    unknown: 'not-allowed',
  });
  assert.deepEqual(metadata, {
    lessonId: 'yoruba-greetings',
    lessonType: 'lesson',
    language: 'yoruba',
    level: 'beginner',
  });
});

test('the app cannot claim a parent or tutor view it did not make', () => {
  assert.equal(isClientEventAllowed('child.dashboard_view', 'child'), false);
  assert.equal(isClientEventAllowed('parent.dashboard_view', 'child'), false);
  assert.equal(isClientEventAllowed('tutor.dashboard_view', 'parent'), false);
  assert.equal(isClientEventAllowed('learning.lesson_completed', 'child'), true);
  assert.equal(isClientEventAllowed('learning.lesson_completed', 'educator'), false);
  assert.equal(isClientEventAllowed('auth.signout', 'parent'), true);
  assert.equal(isClientEventAllowed('payment.succeeded', 'parent'), false);
});

test('an event row is shaped for the database and the route drops its query string', () => {
  const row = buildActivityEvent({
    actorId: '11111111-1111-4111-8111-111111111111',
    actorRole: 'child',
    eventType: 'learning.lesson_completed',
    entityType: 'lesson',
    entityId: 'yoruba-greetings',
    route: '/#/lesson?token=secret',
    source: 'app',
    metadata: { lessonType: 'lesson', email: 'private@example.com' },
    dedupeKey: 'lesson:one',
  });
  assert.equal(row.actor_role, 'child');
  assert.equal(row.event_type, 'learning.lesson_completed');
  assert.equal(row.route, '/#/lesson');
  assert.deepEqual(row.metadata, { lessonType: 'lesson' });
  assert.equal(row.dedupe_key, 'lesson:one');
});

test('unknown events are rejected before they reach the database', async () => {
  let inserts = 0;
  const admin = { from: () => ({ insert: async () => { inserts += 1; return { error: null }; } }) };
  const recorded = await recordActivityEvent(admin, { eventType: 'made.up' });
  assert.equal(recorded, false);
  assert.equal(inserts, 0);
});

test('an activity insert failure is swallowed so the product path continues', async () => {
  const admin = {
    from: () => ({
      insert: async () => ({ error: { code: '42501', message: 'permission denied' } }),
    }),
  };
  const recorded = await recordActivityEvent(admin, { eventType: 'auth.signin', actorRole: 'parent' });
  assert.equal(recorded, false);
});

test('a duplicate dedupe key counts as already recorded', async () => {
  const admin = {
    from: () => ({
      insert: async () => ({ error: { code: '23505', message: 'duplicate key value' } }),
    }),
  };
  const recorded = await recordActivityEvent(admin, {
    eventType: 'payment.succeeded',
    actorRole: 'parent',
    dedupeKey: 'payment:one',
  });
  assert.equal(recorded, true);
});

function recentSignInAdmin(existing = []) {
  const inserts = [];
  return {
    inserts,
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                eq() {
                  return {
                    gte() {
                      return { limit: async () => ({ data: existing, error: null }) };
                    },
                  };
                },
              };
            },
          };
        },
        insert: async (row) => {
          inserts.push(row);
          return { error: null };
        },
      };
    },
  };
}

test('a recent session records the sign-in when the browser beacon is missing', async () => {
  const admin = recentSignInAdmin();
  const user = { last_sign_in_at: new Date().toISOString() };
  const profile = { id: '11111111-1111-4111-8111-111111111111', role: 'parent' };
  const recorded = await recordRecentSignIn(admin, user, profile, { url: '/api/dashboard/parent' });
  assert.equal(recorded, true);
  assert.equal(admin.inserts.length, 1);
  assert.equal(admin.inserts[0].event_type, 'auth.signin');
  assert.equal(admin.inserts[0].source, 'server');
  assert.match(admin.inserts[0].dedupe_key, /^auth-signin:/);
});

test('a sign-in already recorded by the browser is not written twice', async () => {
  const admin = recentSignInAdmin([{ id: 'existing' }]);
  const user = { last_sign_in_at: new Date().toISOString() };
  const profile = { id: '11111111-1111-4111-8111-111111111111', role: 'parent' };
  const recorded = await recordRecentSignIn(admin, user, profile);
  assert.equal(recorded, false);
  assert.equal(admin.inserts.length, 0);
});

test('an old session does not create a fresh sign-in event', async () => {
  const admin = recentSignInAdmin();
  const user = { last_sign_in_at: new Date(Date.now() - 11 * 60 * 1000).toISOString() };
  const profile = { id: '11111111-1111-4111-8111-111111111111', role: 'parent' };
  const recorded = await recordRecentSignIn(admin, user, profile);
  assert.equal(recorded, false);
  assert.equal(admin.inserts.length, 0);
});

test('the IP is stored as a stable hash rather than a readable address', () => {
  const req = { headers: { 'x-forwarded-for': '203.0.113.8, 10.0.0.1' } };
  const first = hashActivityAddress(req);
  const second = hashActivityAddress(req);
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(first.includes('203.0.113.8'), false);
});
