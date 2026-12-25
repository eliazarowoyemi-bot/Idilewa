import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/dashboardEducator.js';

const educatorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherTutorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const mineOne = '44444444-4444-4444-8444-444444444441';
const mineTwo = '44444444-4444-4444-8444-444444444442';
const notMine = '55555555-5555-4555-8555-555555555555';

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

function requestUrl(input) {
  if (input instanceof URL) return input;
  return new URL(String(input?.url || input));
}

function idsFromQuery(raw) {
  const value = String(raw || '');
  if (!value.startsWith('in.(')) return [];
  return value.replace(/^in\.\(/, '').replace(/\)$/, '').split(',').filter(Boolean);
}

// Two lessons belong to this tutor, one to somebody else.
function mockBackend() {
  const previousFetch = globalThis.fetch;
  const state = { deletes: [], deletedIds: [] };
  const lessons = [
    { id: mineOne, educator_id: educatorId },
    { id: mineTwo, educator_id: educatorId },
    { id: notMine, educator_id: otherTutorId },
  ];
  globalThis.fetch = async (input, init = {}) => {
    const url = requestUrl(input);
    const method = (init.method || 'GET').toUpperCase();
    const path = url.pathname;
    const query = url.searchParams;

    if (path === '/auth/v1/user') {
      return jsonResponse({ id: educatorId, email: 'tutor@example.com', email_confirmed_at: '2026-01-01T00:00:00.000Z' });
    }
    if (path === '/rest/v1/profiles') {
      if (query.get('id') === `eq.${educatorId}`) {
        return jsonResponse({ id: educatorId, email: 'tutor@example.com', name: 'Tutor', role: 'educator', points: 0, streak: 0 });
      }
      return jsonResponse([]);
    }
    if (path === '/rest/v1/educator_zoom_meetings') {
      const wanted = idsFromQuery(query.get('id'));
      const owner = String(query.get('educator_id') || '').replace(/^eq\./, '');
      if (method === 'DELETE') {
        state.deletes.push({ ids: wanted, owner });
        state.deletedIds.push(...wanted);
        return new Response(null, { status: 204 });
      }
      const owned = lessons.filter((row) => wanted.includes(row.id) && row.educator_id === owner);
      return jsonResponse(owned.map((row) => ({ id: row.id })));
    }
    throw new Error(`Unexpected request: ${method} ${url.href}`);
  };
  return {
    state,
    restore() { globalThis.fetch = previousFetch; },
  };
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

function deleteRequest(meetingIds) {
  return {
    method: 'POST',
    url: '/api/dashboard/educator',
    headers: { authorization: 'Bearer test-token' },
    body: { action: 'delete-zoom-meetings', meetingIds },
  };
}

async function call(meetingIds) {
  const response = createResponse();
  await handler(deleteRequest(meetingIds), response);
  return response;
}

test('a tutor clears a batch of lessons and keeps only their own', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = await call([mineOne, mineTwo, notMine]);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.deleted, 2);
    assert.deepEqual([...response.body.deletedIds].sort(), [mineOne, mineTwo].sort());
    assert.equal(response.body.skipped, 1, 'another tutor\'s lesson is never deleted');
    assert.deepEqual(backend.state.deletedIds.sort(), [mineOne, mineTwo].sort());
    assert.equal(backend.state.deletes.length, 1, 'one delete call for the whole batch');
    assert.equal(backend.state.deletes[0].owner, educatorId, 'the delete is scoped to the signed-in tutor');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('the same lesson sent twice is deleted once', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = await call([mineOne, mineOne.toUpperCase(), mineOne]);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.deleted, 1);
    assert.deepEqual(backend.state.deletedIds, [mineOne]);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('a batch of nothing is refused before any delete', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = await call([]);
    assert.equal(response.statusCode, 400);
    assert.match(response.body.error, /at least one lesson/i);
    assert.equal(backend.state.deletes.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('ids that are not lesson ids are ignored rather than trusted', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = await call(['../../etc/passwd', '*', 'not-a-uuid']);
    assert.equal(response.statusCode, 400);
    assert.equal(backend.state.deletes.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('lessons that are not this tutor\'s answer 404 and nothing is deleted', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const response = await call([notMine]);
    assert.equal(response.statusCode, 404);
    assert.match(response.body.error, /not found/i);
    assert.equal(backend.state.deletes.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('an oversized batch is refused with a smaller-batch message', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  try {
    const many = Array.from({ length: 201 }, (_, index) => `66666666-6666-4666-8666-66666666${String(index).padStart(4, '0')}`);
    const response = await call(many);
    assert.equal(response.statusCode, 400);
    assert.match(response.body.error, /up to 200/i);
    assert.equal(backend.state.deletes.length, 0);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
