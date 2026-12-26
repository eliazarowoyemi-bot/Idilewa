import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/dashboardEducator.js';

const educatorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const requestId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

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

function mockBackendFetch({ connection = null } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname === '/rest/v1/profiles') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0, parent_consent_request_id: null });
    }
    if (url.pathname === '/rest/v1/educator_connection_requests') {
      if (init.method === 'GET') {
        if (connection) return jsonResponse([connection]);
        return jsonResponse([]);
      }
      return jsonResponse(connection ? [connection] : []);
    }
    if (url.pathname === '/rest/v1/tutor_teaching_requests') {
      if (init.method === 'GET') return jsonResponse([]);
      if (init.method === 'POST') return jsonResponse([{ id: 'teaching-request-id' }], 201);
      return jsonResponse([]);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') {
      return jsonResponse([]);
    }
    if (['/rest/v1/tutor_messages', '/rest/v1/lesson_feedback', '/rest/v1/educator_zoom_meetings'].includes(url.pathname)) {
      return jsonResponse([]);
    }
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

test('educator dashboard rejects unsupported methods', async () => {
  const response = createResponse();
  await handler({ method: 'DELETE', url: '/api/dashboard/educator', headers: {} }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'GET, POST');
});

test('educator dashboard requires authentication', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/dashboard/educator', headers: {} }, response);
    assert.equal(response.statusCode, 401);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('educator dashboard GET returns educator data for authenticated tutor', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer test.session.token' }, url: '/api/dashboard/educator' }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.educator.name, 'Tutor');
    assert.deepEqual(response.body.learners, []);
    assert.deepEqual(response.body.requests, []);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('a learner-sent pending request reaches the tutor dashboard name-only', async () => {
  const restoreSecrets = withTestSecrets();
  const previousFetch = globalThis.fetch;
  const childId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const connection = {
    id: requestId,
    child_id: childId,
    educator_id: educatorId,
    guardian_request_id: null,
    status: 'pending_guardian',
    initiated_by: 'learner',
    learner_message: 'Please help me with Yorùbá tones.',
    created_at: new Date().toISOString(),
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname === '/rest/v1/profiles') {
      if ((url.searchParams.get('id') || '').startsWith('in.(')) {
        return jsonResponse([{ id: childId, name: 'Tomi', role: 'child', bio: 'private learner bio', email: 'learner@example.com' }]);
      }
      if (url.searchParams.get('role') === 'eq.parent' || url.searchParams.get('role') === 'eq.child') return jsonResponse([]);
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0, parent_consent_request_id: null });
    }
    if (url.pathname === '/rest/v1/educator_connection_requests') {
      return jsonResponse((init.method || 'GET') === 'GET' ? [connection] : []);
    }
    if (['/rest/v1/guardian_access_requests', '/rest/v1/tutor_teaching_requests', '/rest/v1/tutor_messages', '/rest/v1/lesson_feedback', '/rest/v1/educator_zoom_meetings', '/rest/v1/children', '/rest/v1/progress', '/rest/v1/code_submissions', '/rest/v1/voice_submissions'].includes(url.pathname)) {
      return jsonResponse([]);
    }
    throw new Error(`Unexpected mocked request: ${url.pathname} ${init.method || 'GET'}`);
  };
  const response = createResponse();
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer test.session.token' }, url: '/api/dashboard/educator' }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.requests.length, 1);
    assert.equal(response.body.requests[0].learner, 'Tomi');
    assert.equal(response.body.requests[0].status, 'pending_guardian');
    assert.equal(response.body.requests[0].initiatedBy, 'learner');
    assert.equal(response.body.notifications.length, 1);
    assert.equal(response.body.notifications[0].learner, 'Tomi');
    assert.equal(response.body.notifications[0].type, 'tutor_request');
    const serialised = JSON.stringify({ requests: response.body.requests, notifications: response.body.notifications });
    assert.equal(serialised.includes('private learner bio'), false, 'pending requests stay name-only');
    assert.equal(serialised.includes('learner@example.com'), false, 'learner emails stay private');
  } finally {
    globalThis.fetch = previousFetch;
    restoreSecrets();
  }
});

test('accepting a teaching request does not mutate the guardian connection', async () => {
  const restoreSecrets = withTestSecrets();
  const connection = {
    id: requestId,
    child_id: 'child-id',
    educator_id: educatorId,
    guardian_request_id: 'guardian-id',
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  const backend = mockBackendFetch({ connection });
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      headers: { authorization: 'Bearer test.session.token' },
      url: '/api/dashboard/educator',
      body: { action: 'accept-teaching-request', requestId },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Teaching request accepted.');
    // No mutation (PATCH/PUT/DELETE) should have been issued against connections.
    const mutations = backend.calls.filter(({ url, init }) =>
      url.pathname === '/rest/v1/educator_connection_requests' && init.method && init.method !== 'GET');
    assert.equal(mutations.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('rejecting a teaching request does not mutate the guardian connection', async () => {
  const restoreSecrets = withTestSecrets();
  const connection = {
    id: requestId,
    child_id: 'child-id',
    educator_id: educatorId,
    guardian_request_id: 'guardian-id',
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  const backend = mockBackendFetch({ connection });
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      headers: { authorization: 'Bearer test.session.token' },
      url: '/api/dashboard/educator',
      body: { action: 'reject-teaching-request', requestId },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Teaching request rejected.');
    const mutations = backend.calls.filter(({ url, init }) =>
      url.pathname === '/rest/v1/educator_connection_requests' && init.method && init.method !== 'GET');
    assert.equal(mutations.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('educator dashboard returns approved child and parent bios', async () => {
  const restoreSecrets = withTestSecrets();
  const previousFetch = globalThis.fetch;
  const childId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const guardianId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const connection = {
    id: requestId,
    child_id: childId,
    educator_id: educatorId,
    guardian_request_id: guardianId,
    status: 'approved',
    created_at: new Date().toISOString(),
  };
  const guardian = {
    id: guardianId,
    learner_alias: 'Ada',
    status: 'used',
    claimed_by: childId,
    parent_email: 'parent@example.com',
  };
  const childProfile = {
    id: childId,
    name: 'Ada',
    role: 'child',
    bio: 'I love Yoruba stories and songs.',
    points: 4,
    streak: 2,
    created_at: new Date().toISOString(),
    parent_consent_request_id: guardianId,
  };
  const parentProfile = {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    name: 'Ada Parent',
    email: 'parent@example.com',
    role: 'parent',
    bio: 'We practise family language every evening.',
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname === '/rest/v1/profiles') {
      const role = url.searchParams.get('role');
      if (role === 'eq.child') return jsonResponse([childProfile]);
      if (role === 'eq.parent') return jsonResponse([parentProfile]);
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0, parent_consent_request_id: null });
    }
    if (url.pathname === '/rest/v1/educator_connection_requests') {
      return jsonResponse(init.method === 'GET' ? [connection] : []);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') return jsonResponse([guardian]);
    if (['/rest/v1/progress', '/rest/v1/code_submissions', '/rest/v1/voice_submissions', '/rest/v1/tutor_teaching_requests', '/rest/v1/tutor_messages', '/rest/v1/lesson_feedback', '/rest/v1/educator_zoom_meetings'].includes(url.pathname)) {
      return jsonResponse([]);
    }
    throw new Error(`Unexpected mocked request: ${url.pathname} ${init.method || 'GET'}`);
  };
  const response = createResponse();
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer test.session.token' }, url: '/api/dashboard/educator' }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.learners.length, 1);
    assert.equal(response.body.learners[0].bio, 'I love Yoruba stories and songs.');
    assert.equal(response.body.learners[0].parentName, 'Ada Parent');
    assert.equal(response.body.learners[0].parentBio, 'We practise family language every evening.');
  } finally {
    globalThis.fetch = previousFetch;
    restoreSecrets();
  }
});

test('POST with unsupported action returns 400', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      headers: { authorization: 'Bearer test.session.token' },
      url: '/api/dashboard/educator',
      body: { action: 'do-something-else' },
    }, response);
    assert.equal(response.statusCode, 400);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('educator dashboard lists registered families with their learners', async () => {
  const restoreSecrets = withTestSecrets();
  const previousFetch = globalThis.fetch;
  const parentProfile = {
    id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    name: 'Amaka Okafor',
    email: 'amaka@example.com',
    role: 'parent',
    bio: 'Two learners at home.',
    profile_avatar_path: 'parents/amaka.jpg',
  };
  const childAccount = {
    id: '99999999-9999-4999-8999-999999999999',
    name: 'Tunde',
    role: 'child',
    bio: 'I like stories.',
    profile_avatar_path: 'learners/tunde.jpg',
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/tutor-profile-media')) {
      const body = JSON.parse(init.body || '{}');
      return jsonResponse((body.paths || []).map((path) => ({
        path,
        signedURL: `/object/sign/tutor-profile-media/${path}?token=signed`,
      })));
    }
    if (url.pathname === '/rest/v1/profiles') {
      if ((url.searchParams.get('id') || '').startsWith('in.(')) return jsonResponse([childAccount]);
      if (url.searchParams.get('role') === 'eq.parent') return jsonResponse([parentProfile]);
      if (url.searchParams.get('role') === 'eq.child') return jsonResponse([]);
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0, parent_consent_request_id: null });
    }
    if (url.pathname === '/rest/v1/children') {
      return jsonResponse([{ id: 'managed-1', parent_user_id: parentProfile.id, name: 'Tunde', age_group: '9_12', status: 'active' }]);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') {
      return jsonResponse([{ id: 'claim-1', parent_email: 'amaka@example.com', claimed_by: childAccount.id, learner_alias: 'Tunde', status: 'used' }]);
    }
    if (['/rest/v1/educator_connection_requests', '/rest/v1/tutor_teaching_requests', '/rest/v1/tutor_messages', '/rest/v1/lesson_feedback', '/rest/v1/educator_zoom_meetings'].includes(url.pathname)) {
      return jsonResponse([]);
    }
    throw new Error(`Unexpected mocked request: ${url.pathname} ${init.method || 'GET'}`);
  };
  const response = createResponse();
  try {
    await handler({ method: 'GET', headers: { authorization: 'Bearer test.session.token' }, url: '/api/dashboard/educator' }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.families.length, 1);
    const [family] = response.body.families;
    assert.equal(family.name, 'Amaka Okafor');
    assert.equal(family.bio, 'Two learners at home.');
    assert.equal(family.avatarUrl, 'https://supabase.test/storage/v1/object/sign/tutor-profile-media/parents/amaka.jpg?token=signed');
    assert.equal(family.learners.length, 1, 'the managed child and the claimed account are one learner');
    assert.equal(family.learners[0].bio, 'I like stories.');
    assert.equal(family.learners[0].avatarUrl, 'https://supabase.test/storage/v1/object/sign/tutor-profile-media/learners/tunde.jpg?token=signed');
    assert.equal(JSON.stringify(response.body.families).includes('@'), false, 'guardian emails stay server-side');
  } finally {
    globalThis.fetch = previousFetch;
    restoreSecrets();
  }
});
