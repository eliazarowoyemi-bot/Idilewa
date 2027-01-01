import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/dashboardEducator.js';

const educatorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const meetingRowId = '44444444-4444-4444-8444-444444444444';
// Parent-created profiles, exactly as the guardian dashboard writes them.
const childAda = '11111111-1111-4111-8111-111111111111';
const childTunde = '22222222-2222-4222-8222-222222222222';
const childNoMail = '33333333-3333-4333-8333-333333333333';
const childTemi = '33333333-3333-4333-8333-333333333344';
// The learner sign-ins those children claimed, which meetings link to.
const learnerAda = '99999999-9999-4999-8999-999999999991';
const learnerTunde = '99999999-9999-4999-8999-999999999992';
const parentAda = '77777777-7777-4777-8777-777777777771';
const parentTunde = '77777777-7777-4777-8777-777777777772';
const parentNoMail = '77777777-7777-4777-8777-777777777773';

const children = [
  { id: childAda, name: 'Ada', age_group: '9_12', status: 'active', parent_user_id: parentAda, created_at: '2026-02-01T10:00:00.000Z' },
  { id: childTunde, name: 'Tunde', age_group: '6_8', status: 'active', parent_user_id: parentTunde, created_at: '2026-02-02T10:00:00.000Z' },
  { id: childNoMail, name: 'Bisi', age_group: '6_8', status: 'pending_consent', parent_user_id: parentNoMail, created_at: '2026-02-03T10:00:00.000Z' },
  { id: childTemi, name: 'Temi', age_group: '3_5', status: 'active', parent_user_id: parentAda, created_at: '2026-02-04T10:00:00.000Z' },
];

const parents = [
  { id: parentAda, role: 'parent', name: 'Mrs Okafor', email: 'mrs.okafor@gmail.com' },
  { id: parentTunde, role: 'parent', name: 'Mr Bello', email: 'mr.bello@gmail.com' },
  { id: parentNoMail, role: 'parent', name: 'Mrs Adeyemi', email: null },
];

const learnerProfiles = [
  { id: learnerAda, role: 'child', name: 'Ada', email: 'ada.okafor@gmail.com' },
  { id: learnerTunde, role: 'child', name: 'Tunde', email: 'tunde.bello@gmail.com' },
];

const claims = [
  { parent_email: 'mrs.okafor@gmail.com', learner_alias: 'Ada', child_email: 'ada.okafor@gmail.com', claimed_by: learnerAda, status: 'used' },
  { parent_email: 'mr.bello@gmail.com', learner_alias: 'Tunde', child_email: 'tunde.bello@gmail.com', claimed_by: learnerTunde, status: 'used' },
];

const allProfiles = [...parents, ...learnerProfiles];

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

// postgrest-js asks for a single object through the Accept header, so the mock
// has to answer with an object for `.single()` to succeed.
function single(response, rows, init) {
  const accept = new Headers(init.headers || {}).get('accept') || '';
  if (!accept.includes('vnd.pgrst.object')) return response;
  return new Response(JSON.stringify(rows[0]), {
    status: response.status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestUrl(input) {
  if (input instanceof URL) return input;
  return new URL(String(input?.url || input));
}

function mockBackend({ connections = [] } = {}) {
  const previousFetch = globalThis.fetch;
  const state = { brevo: [], zoomCreates: [], meetingInserts: [], guardianInvites: [] };
  globalThis.fetch = async (input, init = {}) => {
    const url = requestUrl(input);
    const method = (init.method || 'GET').toUpperCase();
    const query = url.searchParams;
    const path = url.pathname;

    if (path === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (path === '/rest/v1/profiles') {
      const rawId = String(query.get('id') || '');
      const ids = rawId.startsWith('in.(') ? rawId.replace(/^in\.\(/, '').replace(/\)$/, '').split(',') : [];
      const wanted = ids.filter(Boolean);
      if (query.get('role') === 'eq.child') {
        return jsonResponse(wanted.length
          ? learnerProfiles.filter((row) => wanted.includes(row.id))
          : learnerProfiles);
      }
      if (query.get('role') === 'eq.parent') return jsonResponse(parents);
      if (query.get('id') === `eq.${educatorId}`) {
        return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0 });
      }
      if (wanted.length) {
        return jsonResponse(allProfiles.filter((row) => wanted.includes(row.id)));
      }
      if (rawId.startsWith('eq.')) {
        return jsonResponse(allProfiles.find((row) => row.id === rawId.slice(3)) || null);
      }
      return jsonResponse([]);
    }
    if (path === '/rest/v1/children') {
      const ids = String(query.get('id') || '').replace(/^in\.\(/, '').replace(/\)$/, '').split(',');
      const wanted = ids.filter(Boolean);
      return jsonResponse(wanted.length ? children.filter((child) => wanted.includes(child.id)) : children);
    }
    if (path === '/rest/v1/guardian_access_requests') {
      return jsonResponse(claims);
    }
    if (path === '/rest/v1/educator_connection_requests') {
      if (method === 'GET') {
        const ids = String(query.get('child_id') || '').replace(/^in\.\(/, '').replace(/\)$/, '').split(',');
        const wanted = ids.filter(Boolean);
        return jsonResponse(wanted.length ? connections.filter((row) => wanted.includes(row.child_id)) : connections);
      }
      return jsonResponse([]);
    }
    if (path === '/rest/v1/educator_zoom_meetings') {
      if (method === 'POST') {
        state.meetingInserts.push(JSON.parse(init.body));
        return single(jsonResponse([{ id: meetingRowId }], 201), [{ id: meetingRowId }], init);
      }
      return jsonResponse([]);
    }
    if (path === '/rest/v1/lesson_bookings') {
      if (method === 'POST') {
        const body = JSON.parse(init.body);
        const rows = Array.isArray(body) ? body : [body];
        state.guardianInvites.push(...rows);
        const bookings = rows.map((row, index) => ({
          id: `77777777-7777-4777-8777-77777777777${index}`,
          learner_id: row.learner_id,
        }));
        return single(jsonResponse(bookings, 201), bookings, init);
      }
      return jsonResponse([]);
    }
    if (['/rest/v1/tutor_teaching_requests', '/rest/v1/tutor_messages', '/rest/v1/lesson_feedback',
      '/rest/v1/progress', '/rest/v1/code_submissions', '/rest/v1/voice_submissions'].includes(path)) {
      return jsonResponse([]);
    }
    if (url.hostname === 'zoom.us' && path === '/oauth/token') {
      return jsonResponse({ access_token: 'zoom-token', expires_in: 3600 });
    }
    if (url.hostname === 'api.zoom.us' && path === '/v2/users/me/meetings') {
      state.zoomCreates.push(JSON.parse(init.body));
      return jsonResponse({
        id: 98765432101,
        password: 'pass123',
        join_url: 'https://zoom.us/j/98765432101?pwd=pass123',
        start_url: 'https://zoom.us/s/98765432101?zak=host',
      });
    }
    if (url.hostname === 'api.brevo.com') {
      state.brevo.push(JSON.parse(init.body));
      return jsonResponse({}, 201);
    }
    throw new Error(`Unexpected request: ${method} ${url.href}`);
  };
  return {
    state,
    restore() { globalThis.fetch = previousFetch; },
  };
}

function withTestSecrets() {
  const names = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'GUARDIAN_TOKEN_SECRET', 'APP_BASE_URL'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-guardian-token-secret-at-least-32-chars';
  process.env.APP_BASE_URL = 'https://idilewa.com';
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

function postRequest(body) {
  return {
    method: 'POST',
    url: '/api/dashboard/educator',
    headers: { authorization: 'Bearer test-token' },
    body,
  };
}

const approvedConnection = (learnerUserId) => ({
  id: `conn-${learnerUserId.slice(-4)}`,
  child_id: learnerUserId,
  status: 'approved',
  created_at: '2026-02-10T10:00:00.000Z',
});

test('the tutor sees every child profile, with masked addresses only', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = createResponse();
    await handler({ method: 'GET', url: '/api/dashboard/educator', headers: { authorization: 'Bearer test-token' } }, response);
    assert.equal(response.statusCode, 200);
    const directory = response.body.children;
    assert.equal(directory.length, 4);
    assert.deepEqual(directory.map((child) => child.name).sort(), ['Ada', 'Bisi', 'Temi', 'Tunde']);
    const temi = directory.find((child) => child.id === childTemi);
    assert.equal(temi.guardianHint, 'm•••@gmail.com', 'a child without a sign-in still reaches their guardian');
    assert.equal(temi.deliveryHint, '', 'no learner address exists yet');
    assert.equal(temi.canEmail, true);
    const ada = directory.find((child) => child.id === childAda);
    assert.equal(ada.deliveryHint, 'a•••@gmail.com');
    assert.equal(ada.guardianHint, 'm•••@gmail.com');
    assert.equal(ada.guardianName, 'Mrs Okafor');
    assert.equal(ada.canEmail, true);
    const bisi = directory.find((child) => child.id === childNoMail);
    assert.equal(bisi.canEmail, false);
    assert.equal(bisi.deliveryHint, '');
    const serialized = JSON.stringify(response.body);
    assert.ok(!serialized.includes('ada.okafor@gmail.com'), 'the full child address must never leave the server');
    assert.ok(!serialized.includes('mrs.okafor@gmail.com'), 'the full guardian address must never leave the server');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('one meeting is created for several children and every child is emailed at their own address', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend({ connections: [approvedConnection(learnerAda), approvedConnection(learnerTunde)] });
  try {
    const response = createResponse();
    await handler(postRequest({
      action: 'create-zoom-meeting',
      childIds: [childAda, childTunde],
      topic: 'Yorùbá tones',
      details: 'Tone marks on verbs, with practice sentences.',
      startAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMinutes: 30,
    }), response);

    assert.equal(response.statusCode, 200, JSON.stringify(response.body));
    assert.equal(backend.state.zoomCreates.length, 1, 'the children share one meeting');

    const meeting = backend.state.zoomCreates[0];
    assert.equal(meeting.type, 2);
    // No admission step: the child, the tutor and the safeguarding observer all
    // reach one lesson without the tutor stopping to admit each of them.
    assert.equal(meeting.settings.waiting_room, false);
    assert.equal(meeting.settings.join_before_host, false, 'the room opens when the tutor arrives');
    assert.equal(meeting.settings.auto_recording, 'cloud', 'the lesson records itself for safeguarding');
    assert.equal(meeting.settings.approval_type, 2, 'no registration step blocks the second child');
    assert.equal(meeting.settings.use_pmi, false);
    assert.match(meeting.topic, /Ada/);
    assert.match(meeting.topic, /Tunde/);

    const lessonEmails = backend.state.brevo.filter((mail) => /^Your Idilewa lesson:/.test(mail.subject));
    const addresses = lessonEmails.flatMap((mail) => mail.to.map((entry) => entry.email)).sort();
    assert.deepEqual(addresses, [
      'ada.okafor@gmail.com',
      'mr.bello@gmail.com',
      'mrs.okafor@gmail.com',
      'tunde.bello@gmail.com',
    ]);
    const roomUrl = `https://idilewa.com/lesson-room?room=${meetingRowId}`;
    for (const mail of lessonEmails) {
      assert.equal(mail.to.length, 1, 'each inbox gets a private copy');
      assert.match(mail.htmlContent, new RegExp(roomUrl.replace(/[.?]/g, '\\$&')), 'the family is sent to the Idilewa room');
      assert.doesNotMatch(mail.htmlContent, /zoom\.us/i, 'the family is never sent to Zoom');
      assert.doesNotMatch(mail.textContent || '', /zoom\.us/i);
      assert.match(mail.htmlContent, /2 learners/);
    }
    assert.ok(
      backend.state.brevo.some((mail) => mail.to[0].email === 'tutor@example.com'),
      'the tutor still gets a copy',
    );

    assert.equal(backend.state.meetingInserts.length, 1);
    const saved = backend.state.meetingInserts[0];
    assert.equal(saved.child_id, learnerAda, 'the meeting links to the learner sign-in the guardian dashboard reads');
    assert.equal(saved.learner_name, 'Ada, Tunde');
    assert.equal(saved.child_email, 'ada.okafor@gmail.com, tunde.bello@gmail.com');
    assert.equal(saved.parent_email, 'mrs.okafor@gmail.com, mr.bello@gmail.com');

    assert.equal(response.body.joinerCount, 2);
    assert.deepEqual(response.body.audience.map((entry) => entry.name), ['Ada', 'Tunde']);
    assert.equal(backend.state.guardianInvites.length, 0, 'connected families already consented');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('a child the tutor is not connected with still reaches their guardian for approval', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend({ connections: [approvedConnection(learnerAda)] });
  try {
    const response = createResponse();
    await handler(postRequest({
      action: 'create-zoom-meeting',
      childIds: [childAda, childTunde],
      topic: 'Greetings',
      details: 'Everyday greetings for the whole family.',
      startAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMinutes: 30,
    }), response);

    assert.equal(response.statusCode, 200, JSON.stringify(response.body));
    assert.equal(backend.state.guardianInvites.length, 1, 'only the unconnected family is asked');
    assert.equal(backend.state.guardianInvites[0].learner_id, learnerTunde);
    assert.equal(backend.state.guardianInvites[0].guardian_email, 'mr.bello@gmail.com');
    assert.ok(
      backend.state.brevo.some((mail) => mail.to[0].email === 'mr.bello@gmail.com'
        && /live classroom/i.test(mail.subject)
        && /guardian-connection\.html\?token=/.test(mail.htmlContent)),
      'the guardian receives the approval link',
    );
    const invited = backend.state.brevo.map((mail) => mail.to[0].email);
    assert.ok(invited.includes('tunde.bello@gmail.com'), 'the child is emailed either way');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('a child without an address is reported instead of silently dropped', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend({ connections: [approvedConnection(learnerAda)] });
  try {
    const response = createResponse();
    await handler(postRequest({
      action: 'create-zoom-meeting',
      childIds: [childAda, childNoMail],
      topic: 'Numbers',
      details: 'Counting from one to ten in Yorùbá.',
      startAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMinutes: 30,
    }), response);

    assert.equal(response.statusCode, 200, JSON.stringify(response.body));
    assert.equal(response.body.joinerCount, 1);
    assert.deepEqual(response.body.withoutEmail.map((entry) => entry.name), ['Bisi']);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('resending reaches every address stored on the meeting', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = requestUrl(input);
    if (url.pathname === '/rest/v1/educator_zoom_meetings' && (init.method || 'GET') === 'GET') {
      return jsonResponse({
        id: meetingRowId,
        educator_id: educatorId,
        topic: 'Yorùbá tones · Ada, Tunde',
        start_at: new Date(Date.now() + 3_600_000).toISOString(),
        duration_minutes: 30,
        details: 'Tone marks.',
        join_url: 'https://zoom.us/j/98765432101?pwd=pass123',
        start_url: 'https://zoom.us/s/98765432101?zak=host',
        meeting_password: 'pass123',
        learner_name: 'Ada, Tunde',
        child_email: 'ada.okafor@gmail.com, tunde.bello@gmail.com',
        parent_email: 'mrs.okafor@gmail.com, mr.bello@gmail.com',
      });
    }
    return previousFetch(input, init);
  };
  try {
    const response = createResponse();
    await handler(postRequest({ action: 'send-zoom-meeting-email', meetingId: meetingRowId }), response);
    assert.equal(response.statusCode, 200, JSON.stringify(response.body));
    const addresses = backend.state.brevo
      .filter((mail) => /^Your Idilewa lesson:/.test(mail.subject))
      .flatMap((mail) => mail.to.map((entry) => entry.email))
      .sort();
    assert.deepEqual(addresses, [
      'ada.okafor@gmail.com',
      'mr.bello@gmail.com',
      'mrs.okafor@gmail.com',
      'tunde.bello@gmail.com',
    ]);
  } finally {
    globalThis.fetch = previousFetch;
    restoreSecrets();
  }
});

test('a child with no sign-in yet still reaches their guardian', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = createResponse();
    await handler(postRequest({
      action: 'create-zoom-meeting',
      childIds: [childTemi],
      topic: 'First words',
      details: 'Simple greetings for a first lesson.',
      startAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMinutes: 30,
    }), response);

    assert.equal(response.statusCode, 200, JSON.stringify(response.body));
    assert.equal(backend.state.meetingInserts[0].child_id, null, 'no learner sign-in means no row to link');
    assert.equal(backend.state.meetingInserts[0].parent_email, 'mrs.okafor@gmail.com');
    const addresses = backend.state.brevo
      .filter((mail) => /^Your Idilewa lesson:/.test(mail.subject))
      .flatMap((mail) => mail.to.map((entry) => entry.email));
    assert.deepEqual(addresses, ['mrs.okafor@gmail.com'], 'the guardian is the one who can act');
    assert.deepEqual(response.body.withoutEmail, []);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
