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

const learnerRow = {
  id: learnerId,
  email: 'learner@example.com',
  name: 'Túndé',
  role: 'child',
  points: 120,
  streak: 4,
  parent_consent_request_id: 'guardian-request-id',
};

const educatorRow = {
  id: educatorId,
  name: 'Adéọlá Bakare',
  bio: 'Patient Yorùbá tutor.',
  teaching_focus: 'Conversation',
  teaching_language: 'yoruba',
  role: 'educator',
  email: 'tutor@example.com',
  tutor_directory_listed: true,
};

function mockBackendFetch({ role = 'child', connections = [], meetings = [], progress = [], guardian = null } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  const learnerProfile = { ...learnerRow, role };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: learnerId, email: 'learner@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname === '/rest/v1/profiles') {
      const method = (init.method || 'GET').toUpperCase();
      if (method === 'PATCH') return jsonResponse({ ...learnerProfile, ...JSON.parse(init.body || '{}') });
      const idFilter = url.searchParams.get('id') || '';
      const roleFilter = url.searchParams.get('role') || '';
      if (roleFilter.startsWith('in.(')) return jsonResponse([educatorRow]);
      if (idFilter.startsWith('in.(')) return jsonResponse([educatorRow]);
      if (idFilter.startsWith('eq.')) return jsonResponse(idFilter.includes(educatorId) ? educatorRow : learnerProfile);
      return jsonResponse(learnerProfile);
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/tutor-profile-media')) {
      const body = JSON.parse(init.body || '{}');
      return jsonResponse((body.paths || []).map((path) => ({
        path,
        signedURL: `/object/sign/tutor-profile-media/${path}?token=signed`,
      })));
    }
    if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
      const storagePath = decodeURIComponent(url.pathname.slice('/storage/v1/object/upload/sign/'.length));
      return jsonResponse({ url: `/object/upload/sign/${storagePath}?token=test-upload-token` });
    }
    if (url.pathname === '/rest/v1/rpc/guardian_rate_limit') return jsonResponse(true);
    if (url.origin === 'https://api.brevo.com') return jsonResponse({ messageId: 'test-message' });
    if (url.pathname === '/rest/v1/educator_connection_requests') {
      const method = (init.method || 'GET').toUpperCase();
      if (method === 'POST') return jsonResponse({ id: connectionId });
      if (method === 'PATCH') return jsonResponse({ id: connectionId });
      if (method === 'DELETE') return jsonResponse([]);
      return jsonResponse(connections);
    }
    if (url.pathname === '/rest/v1/educator_zoom_meetings') return jsonResponse(meetings);
    if (url.pathname === '/rest/v1/progress') return jsonResponse(progress);
    if (url.pathname === '/rest/v1/code_submissions') return jsonResponse([{ user_id: learnerId, created_at: '2026-12-01T10:00:00.000Z' }]);
    if (url.pathname === '/rest/v1/voice_submissions') {
      return jsonResponse([{ user_id: learnerId, audio_score: 80, created_at: '2026-12-01T10:00:00.000Z' }]);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') return jsonResponse(guardian);
    if (url.pathname === '/rest/v1/lesson_bookings') {
      const method = (init.method || 'GET').toUpperCase();
      if (method === 'POST') return jsonResponse({ id: 'booking-id', status: 'pending_guardian', starts_at: '2026-12-21T10:00:00.000Z', duration_minutes: 45 });
      if (method === 'PATCH') return jsonResponse({ id: 'booking-id', status: 'pending_guardian' });
      if (method === 'DELETE') return jsonResponse([]);
      return jsonResponse([]);
    }
    if (url.pathname === '/rest/v1/lesson_feedback') {
      return jsonResponse([]);
    }
    if (url.pathname === '/rest/v1/tutor_messages') {
      const method = (init.method || 'GET').toUpperCase();
      if (method === 'POST') return jsonResponse({ id: 'message-id', status: 'pending_guardian' });
      if (method === 'PATCH') return jsonResponse({ id: 'message-id', status: 'pending_guardian' });
      if (method === 'DELETE') return jsonResponse([]);
      return jsonResponse([]);
    }
    if (url.pathname.startsWith('/auth/v1/admin/users/')) {
      return jsonResponse({ user: { id: learnerId, user_metadata: {} } });
    }
    throw new Error(`Unexpected mocked request: ${url.pathname} ${init.method || 'GET'}`);
  };
  return { calls, restore() { globalThis.fetch = previousFetch; } };
}

function withTestSecrets() {
  const names = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'GUARDIAN_TOKEN_SECRET', 'APP_BASE_URL'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  process.env.APP_BASE_URL = 'https://idilewa.com';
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
      start_at: '2027-12-18T16:00:00.000Z',
      duration_minutes: 45,
      topic: 'Yorùbá conversation',
      details: 'Bring your practice words.',
      learner_name: 'Túndé',
      created_at: '2026-12-15T09:00:00.000Z',
      started_at: null,
      ended_at: null,
      start_notified_at: null,
      end_notified_at: null,
    }, {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      zoom_meeting_id: '9002',
      join_url: 'https://zoom.us/j/9002',
      start_at: '2026-12-29T16:00:00.000Z',
      duration_minutes: 30,
      topic: 'Elapsed lesson',
      learner_name: 'Túndé',
      started_at: null,
      ended_at: null,
      start_notified_at: null,
      end_notified_at: null,
    }, {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
      zoom_meeting_id: '9003',
      join_url: 'https://zoom.us/j/9003',
      start_at: '2026-12-28T16:00:00.000Z',
      duration_minutes: 60,
      topic: 'Ended lesson',
      learner_name: 'Túndé',
      created_at: '2026-12-15T09:00:00.000Z',
      started_at: '2026-12-28T16:00:00.000Z',
      ended_at: '2026-12-28T16:20:00.000Z',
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
    assert.deepEqual(response.body.directory, [], 'connected tutors leave the directory');
    assert.equal(response.body.learner.avatarUrl, '');
    const adminUserLookups = backend.calls.filter(({ url }) => url.pathname === `/auth/v1/admin/users/${learnerId}`);
    assert.equal(adminUserLookups.length, 0, 'the dashboard reuses the authenticated user record');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('a tutor photo is signed for the learner, so the directory shows a face not a blank circle', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({
    connections: [approvedConnection],
  });
  const response = createResponse();
  const previousAvatar = educatorRow.profile_avatar_path;
  educatorRow.profile_avatar_path = 'tutors/adeola.jpg';
  try {
    await handler({ method: 'GET', url: '/api/dashboard/child', headers: { authorization: 'Bearer test.session.token' } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(
      response.body.tutors[0].avatarUrl,
      'https://supabase.test/storage/v1/object/sign/tutor-profile-media/tutors/adeola.jpg?token=signed',
    );
    const signCall = backend.calls.find(({ url }) => url.pathname.startsWith('/storage/v1/object/sign/tutor-profile-media'));
    assert.ok(signCall, 'the private bucket is asked for a short-lived URL');
    assert.match(JSON.stringify(response.body), /token=signed/);
  } finally {
    educatorRow.profile_avatar_path = previousAvatar;
    backend.restore();
    restoreSecrets();
  }
});

test('a learner can upload and save a headshot for their own profile', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const uploadResponse = createResponse();
  const saveResponse = createResponse();
  const refused = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'avatar-upload-url', contentType: 'image/jpeg', size: 120000 },
    }, uploadResponse);
    assert.equal(uploadResponse.statusCode, 200);
    assert.match(uploadResponse.body.path, new RegExp(`^${learnerId}/avatar/[0-9a-f-]{36}[.]jpg$`));
    assert.equal(uploadResponse.body.token, 'test-upload-token');
    assert.equal(uploadResponse.body.bucket, 'tutor-profile-media');

    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'save-avatar', path: uploadResponse.body.path },
    }, saveResponse);
    assert.equal(saveResponse.statusCode, 200);
    assert.equal(
      saveResponse.body.avatarUrl,
      `https://supabase.test/storage/v1/object/sign/tutor-profile-media/${uploadResponse.body.path}?token=signed`,
    );
    const patch = backend.calls.find(({ url, init }) => url.pathname === '/rest/v1/profiles'
      && (init.method || 'GET').toUpperCase() === 'PATCH');
    assert.ok(patch, 'the headshot path is saved on the learner profile');
    assert.equal(JSON.parse(patch.init.body).profile_avatar_path, uploadResponse.body.path);

    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'save-avatar', path: `${educatorId}/avatar/123e4567-e89b-42d3-a456-426614174000.jpg` },
    }, refused);
    assert.equal(refused.statusCode, 400);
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

test('learner can ask a guardian to approve a tutor', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({ guardian: { parent_email: 'Parent@Example.com' } });
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'request-tutor', educatorId, message: 'Please help me with Yorùbá tones.' },
    }, response);

    assert.equal(response.statusCode, 202);
    assert.match(response.body.message, /guardian/i);

    const insert = backend.calls.find(({ url, init }) => url.pathname === '/rest/v1/educator_connection_requests'
      && (init.method || 'GET').toUpperCase() === 'POST');
    assert.ok(insert, 'the request is stored');
    const payload = JSON.parse(insert.init.body);
    assert.equal(payload.status, 'pending_guardian');
    assert.equal(payload.initiated_by, 'learner');
    assert.equal(payload.guardian_email, 'parent@example.com');
    assert.equal(payload.learner_message, 'Please help me with Yorùbá tones.');
    assert.equal(payload.decided_at, null);
    assert.match(payload.guardian_token_hash, /^[0-9a-f]{64}$/);

    const email = backend.calls.find(({ url }) => url.origin === 'https://api.brevo.com');
    assert.ok(email, 'the guardian is emailed');
    const emailBody = JSON.parse(email.init.body);
    assert.equal(emailBody.to[0].email, 'parent@example.com');
    assert.match(emailBody.htmlContent, /guardian-connection\.html\?token=[0-9a-f]{64}/);

    const tutorEmailCall = backend.calls.filter(({ url }) => url.origin === 'https://api.brevo.com')
      .map(({ init }) => JSON.parse(init.body))
      .find((body) => body.to?.[0]?.email === 'tutor@example.com');
    assert.ok(tutorEmailCall, 'the tutor is emailed at once as well');
    assert.match(tutorEmailCall.htmlContent, /Túndé/);
    assert.match(tutorEmailCall.htmlContent, /Tomi|tones|Please help/);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner tutor request needs a linked guardian', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({ guardian: null });
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'request-tutor', educatorId },
    }, response);
    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /parent or guardian/i);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner tutor request rejects an unknown tutor', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({ guardian: { parent_email: 'parent@example.com' } });
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'request-tutor', educatorId: 'not-a-uuid' },
    }, response);
    assert.equal(response.statusCode, 400);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('learner dashboard rejects unknown actions', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/dashboard/child',
      headers: { authorization: 'Bearer test.session.token' },
      body: { action: 'delete-everything' },
    }, response);
    assert.equal(response.statusCode, 400);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
