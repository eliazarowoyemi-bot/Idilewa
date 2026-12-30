import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  getTutoringOverview,
  meetingState,
  normalizeTutoringDays,
  personRef,
  tutoringSince,
} from '../admin/server/tutoring.js';

const apiSource = await readFile(new URL('../admin/api/[...path].js', import.meta.url), 'utf8');
const tutoringSource = await readFile(new URL('../admin/server/tutoring.js', import.meta.url), 'utf8');
const frontendSource = await readFile(new URL('../admin/src/main.jsx', import.meta.url), 'utf8');
const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');

test('tutoring ranges are bounded and produce a UTC window', () => {
  assert.equal(normalizeTutoringDays(1), 1);
  assert.equal(normalizeTutoringDays('30'), 30);
  assert.equal(normalizeTutoringDays(90), 90);
  assert.equal(normalizeTutoringDays(2), 7);
  assert.equal(normalizeTutoringDays('junk'), 7);
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(tutoringSince(7, now), '2026-12-22T12:00:00.000Z');
});

test('meeting state follows the lifecycle without exposing room secrets', () => {
  const now = new Date('2026-12-29T12:00:00.000Z');
  assert.equal(meetingState({ start_at: '2030-12-30T10:00:00.000Z' }, now), 'scheduled');
  assert.equal(meetingState({ start_at: '2026-12-29T10:00:00.000Z' }, now), 'waiting');
  assert.equal(meetingState({ start_at: '2026-12-29T10:00:00.000Z', started_at: '2026-12-29T10:01:00.000Z' }, now), 'live');
  assert.equal(meetingState({ start_at: '2026-12-29T10:00:00.000Z', started_at: '2026-12-29T10:01:00.000Z', ended_at: '2026-12-29T11:00:00.000Z' }, now), 'ended');
  assert.equal(meetingState(null), 'unknown');
  assert.deepEqual(personRef({ id: 'u1', name: 'Ada', role: 'educator', email: 'ada@example.com' }), { id: 'u1', name: 'Ada', role: 'educator' });
  assert.equal(personRef(null), null);
});

test('the tutoring API is read-only and audits the view', () => {
  assert.match(apiSource, /path === 'tutoring'/);
  assert.match(apiSource, /getTutoringOverview\(/);
  assert.match(apiSource, /resourceType: 'tutoring'/);
  assert.match(apiSource, /authenticate\(req\)/);
  assert.doesNotMatch(tutoringSource, /join_url|start_url|meeting_password|parent_email|child_email|guardian_email|guardian_token_hash/i);
  assert.doesNotMatch(tutoringSource, /select=[^`]*\bdetails\b/);
  assert.doesNotMatch(tutoringSource, /select=[^`]*\bsummary\b/);
  assert.doesNotMatch(tutoringSource, /select=[^`]*\bhomework_body\b/);
});

test('the Tutoring screen covers lessons, connections and Zoom', () => {
  assert.match(frontendSource, /function Tutoring\(/);
  assert.match(frontendSource, /api\(`tutoring\?days=\$\{days\}`\)/);
  assert.match(frontendSource, /Upcoming lessons/);
  assert.match(frontendSource, /Connection requests/);
  assert.match(frontendSource, /Recent lessons/);
  assert.match(frontendSource, /Meeting passwords, start links and family emails stay on the server/);
  assert.match(readme, /Phase 4 scope: Tutoring/);
  assert.match(readme, /GET \/api\/tutoring/);
});

test('the tutoring service maps lessons without room secrets or emails', async (t) => {
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
  const originalFetch = global.fetch;
  const tutor = { id: 't1', name: 'Tutor Ada', role: 'educator' };
  const learner = { id: 'l1', name: 'Learner Bola', role: 'child' };
  const meeting = {
    id: 'm1', educator_id: 't1', child_id: 'l1', topic: 'Yorùbá tones', learner_name: 'Bola',
    start_at: '2030-12-30T10:00:00.000Z', duration_minutes: 45, started_at: null, ended_at: null,
    created_at: '2026-12-29T08:00:00.000Z', join_url: 'https://zoom.test/secret-join', start_url: 'https://zoom.test/secret-start',
    meeting_password: 'secret', parent_email: 'parent@example.com', child_email: 'child@example.com',
  };
  const requests = [];
  global.fetch = async (url) => {
    requests.push(String(url));
    const parsed = new URL(String(url));
    const table = parsed.pathname.split('/').pop();
    if (table === 'profiles' && parsed.searchParams.get('id')) {
      return new Response(JSON.stringify([tutor, learner]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'educator_zoom_meetings' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([meeting]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'lesson_bookings' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'b1', learner_id: 'l1', educator_id: 't1', subject: 'Reading', starts_at: '2026-12-30T11:00:00.000Z', duration_minutes: 45, status: 'confirmed', meeting_id: 'm1', created_at: '2026-12-29T08:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'educator_connection_requests' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'c1', educator_id: 't1', child_id: 'l1', status: 'approved', created_at: '2026-12-29T08:00:00.000Z', decided_at: '2026-12-29T09:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'tutor_teaching_requests' && parsed.searchParams.get('limit')) {
      return new Response(JSON.stringify([{ id: 'r1', educator_id: 't1', child_id: 'l1', decision: 'accepted', created_at: '2026-12-29T08:00:00.000Z', decided_at: '2026-12-29T09:00:00.000Z', join_url: 'secret' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (table === 'activity_events') {
      return new Response(JSON.stringify([{ id: 'e1', event_type: 'tutoring.lesson_created', occurred_at: '2026-12-29T08:00:00.000Z' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': '0-0/2' } });
  };
  t.after(() => { global.fetch = originalFetch; });

  const result = await getTutoringOverview({ days: 7 });
  assert.equal(result.stats.upcomingLessons, 2);
  assert.equal(result.stats.completedLessons, 2);
  assert.equal(result.stats.liveLessons, 2);
  assert.equal(result.stats.tutors, 2);
  assert.equal(result.stats.pendingConnections, 2);
  assert.equal(result.stats.confirmedBookings, 2);
  assert.equal(result.stats.confirmedZoomSessions, 2);
  assert.equal(result.upcoming[0].topic, 'Yorùbá tones');
  assert.equal(result.upcoming[0].tutor.name, 'Tutor Ada');
  assert.equal(result.upcoming[0].learner.name, 'Learner Bola');
  assert.equal(result.upcoming[0].state, 'scheduled');
  assert.equal(result.upcoming[0].joinUrl, undefined);
  assert.equal(result.upcoming[0].meetingPassword, undefined);
  assert.equal(result.bookings[0].subject, 'Reading');
  assert.equal(result.connections[0].status, 'approved');
  assert.equal(result.teachingRequests[0].decision, 'accepted');
  assert.equal(result.teachingRequests[0].joinUrl, undefined);
  assert.ok(requests.some((request) => request.includes('educator_zoom_meetings') && !request.includes('join_url')));
});
