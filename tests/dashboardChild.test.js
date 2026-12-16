import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/dashboardChild.js';

const learnerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const educatorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const connectionId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const meetingId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function createResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockBackendFetch({ role = 'child', connections = [], meetings = [], progress = [], guardian = null } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: learnerId, email: 'learner@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname === '/rest/v1/profiles') {
      if (url.searchParams.get('id')?.startsWith('in.(')) {
        return jsonResponse([{
          id: educatorId,
          name: 'Adéọlá Bakare',
          bio: 'Patient Yorùbá tutor.',
          teaching_focus: 'Conversation',
          teaching_language: 'yoruba',
          role: 'educator',
          email: 'tutor@example.com',
        }]);
      }
      return jsonResponse({
        id: learnerId,
        email: 'learner@example.com',
        name: 'Túndé',
        role,
        points: 120,
        streak: 4,
        parent_consent_request_id: 'guardian-request-id',
      });
    }
    if (url.pathname === '/rest/v1/educator_connection_requests') return jsonResponse(connections);
    if (url.pathname === '/rest/v1/educator_zoom_meetings') return jsonResponse(meetings);
    if (url.pathname === '/rest/v1/progress') return jsonResponse(progress);
    if (url.pathname === '/rest/v1/code_submissions') return jsonResponse([{ user_id: learnerId, created_at: '2026-12-01T10:00:00.000Z' }]);
    if (url.pathname === '/rest/v1/voice_submissions') {
      return jsonResponse([{ user_id: learnerId, audio_score: 80, created_at: '2026-12-01T10:00:00.000Z' }]);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') return jsonResponse(guardian);
    throw new Error(`Unexpected mocked request: ${url.pathname} ${init.method || 'GET'}`);
  };
  return { calls, restore() { globalThis.fetch = previousFetch; } };
}

function withTestSecrets() {
  const names = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

const approvedConnection = {
  id: connectionId,
  educator_id: educatorId,
  status: 'approved',
  created_at: '2026-12-01T09:00:00.000Z',
  decided_at: '2026-12-02T09:00:00.000Z',
};

test('learner dashboard rejects unsupported methods', async () => {
  const response = createResponse();
  await handler({ method: 'DELETE', url: '/api/dashboard/child', headers: {} }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'GET, POST');
});

test('learner dashboard requires authentication', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/dashboard/child', headers: {} }, response);
    assert.equal(response.statusCode, 401);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner dashboard is closed to non-learner accounts', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({ role: 'parent' });
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/dashboard/child', headers: { authorization: 'Bearer test.session.token' } }, response);
    assert.equal(response.statusCode, 403);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner dashboard returns approved tutors, requests, progress and lessons', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({
    connections: [approvedConnection, { ...approvedConnection, id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', status: 'pending' }],
    meetings: [{
      id: meetingId,
      zoom_meeting_id: '9001',
      join_url: 'https://zoom.us/j/9001',
      start_url: 'https://zoom.us/s/9001',
      meeting_password: '4821',
      start_at: '2026-12-18T16:00:00.000Z',
      duration_minutes: 45,
      topic: 'Yorùbá conversation',
      details: 'Bring your practice words.',
      learner_name: 'Túndé',
      created_at: '2026-12-15T09:00:00.000Z',
      started_at: null,
      ended_at: null,
      start_notified_at: null,
      end_notified_at: null,
    }],
    progress: [{ user_id: learnerId, lesson_type: 'yoruba', lesson_id: 'greetings', completed_at: '2026-12-10T10:00:00.000Z' }],
    guardian: { id: 'guardian-request-id', parent_email: 'parent@example.com', learner_alias: 'Tundé', status: 'used' },
  });
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/dashboard/child', headers: { authorization: 'Bearer test.session.token' } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.learner.name, 'Túndé');
    assert.equal(response.body.learner.guardianManaged, true);
    assert.equal(response.body.tutors.length, 1);
    assert.equal(response.body.tutors[0].name, 'Adéọlá Bakare');
    assert.equal(response.body.tutors[0].teachingFocus, 'Conversation');
    assert.equal(response.body.requests.length, 2);
    assert.deepEqual(response.body.requests.map((row) => row.status).sort(), ['approved', 'pending']);
    assert.equal(response.body.progress.completedLessons, 1);
    assert.equal(response.body.progress.codingSessions, 1);
    assert.equal(response.body.progress.averageVoiceScore, 80);
    assert.equal(response.body.zoomMeetings.length, 1);
    assert.equal(response.body.zoomMeetings[0].joinUrl, 'https://zoom.us/j/9001');
    // Tutor contact details must never reach the learner browser.
    const payload = JSON.stringify(response.body);
    assert.doesNotMatch(payload, /tutor@example\.com/);
    assert.doesNotMatch(payload, /start_url|zoom\.us\/s\//);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner dashboard with no connections still returns an empty dashboard', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/dashboard/child', headers: { authorization: 'Bearer test.session.token' } }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.tutors, []);
    assert.deepEqual(response.body.requests, []);
    assert.deepEqual(response.body.zoomMeetings, []);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
