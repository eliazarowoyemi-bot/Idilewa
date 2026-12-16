import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/guardianConnectionDecision.js';

const learnerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const educatorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const requestId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const token = 'a'.repeat(64);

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

function withTestSecrets() {
  const names = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'GUARDIAN_TOKEN_SECRET'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

const pendingRequest = {
  id: requestId,
  child_id: learnerId,
  educator_id: educatorId,
  status: 'pending_guardian',
  learner_message: 'Please help me with tones.',
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  created_at: new Date().toISOString(),
  guardian_email: 'parent@example.com',
};

function mockBackend({ request = pendingRequest } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ url, method, init });
    if (url.pathname === '/rest/v1/rpc/guardian_rate_limit') return jsonResponse(true);
    if (url.pathname === '/rest/v1/educator_connection_requests') {
      if (method === 'PATCH') {
        const body = JSON.parse(init.body);
        return jsonResponse({ id: requestId, status: body.status });
      }
      return jsonResponse(request);
    }
    if (url.pathname === '/rest/v1/profiles') {
      const id = url.searchParams.get('id') || '';
      return jsonResponse(id.includes(educatorId)
        ? { name: 'Adéọlá Bakare', teaching_focus: 'Conversation' }
        : { name: 'Túndé' });
    }
    throw new Error(`Unexpected mocked request: ${method} ${url.pathname}`);
  };
  return { calls, restore() { globalThis.fetch = previousFetch; } };
}

test('guardian approval link shows the request without deciding it', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: `/api/guardian/connection?token=${token}`, headers: {} }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.decided, false);
    assert.equal(response.body.learnerAlias, 'Túndé');
    assert.equal(response.body.tutorName, 'Adéọlá Bakare');
    assert.equal(response.body.message, 'Please help me with tones.');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval moves the request to the tutor', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/guardian/connection',
      headers: {},
      body: { token, decision: 'approve' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.status, 'pending');
    assert.equal(response.body.decision, 'approve');

    const patch = backend.calls.find(({ method }) => method === 'PATCH');
    assert.ok(patch, 'the request is updated');
    const payload = JSON.parse(patch.init.body);
    assert.equal(payload.status, 'pending');
    assert.equal(payload.decided_at, null);
    assert.equal(payload.guardian_token_hash, null);
    assert.match(payload.guardian_approved_at, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian decline closes the request without contacting the tutor', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const response = createResponse();
  try {
    await handler({
      method: 'POST',
      url: '/api/guardian/connection',
      headers: {},
      body: { token, decision: 'decline' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.status, 'declined');
    const payload = JSON.parse(backend.calls.find(({ method }) => method === 'PATCH').init.body);
    assert.equal(payload.status, 'declined');
    assert.match(payload.decided_at, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(payload.guardian_token_hash, null);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval rejects a malformed token', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const response = createResponse();
  try {
    await handler({ method: 'GET', url: '/api/guardian/connection?token=short', headers: {} }, response);
    assert.equal(response.statusCode, 400);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval refuses an expired request', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend({
    request: { ...pendingRequest, expires_at: new Date(Date.now() - 1000).toISOString() },
  });
  const response = createResponse();
  try {
    await handler({ method: 'POST', url: '/api/guardian/connection', headers: {}, body: { token, decision: 'approve' } }, response);
    assert.equal(response.statusCode, 410);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval refuses to decide twice', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend({ request: { ...pendingRequest, status: 'pending' } });
  const response = createResponse();
  try {
    await handler({ method: 'POST', url: '/api/guardian/connection', headers: {}, body: { token, decision: 'approve' } }, response);
    assert.equal(response.statusCode, 409);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval rejects unknown decisions and methods', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackend();
  const badDecision = createResponse();
  const badMethod = createResponse();
  try {
    await handler({ method: 'POST', url: '/api/guardian/connection', headers: {}, body: { token, decision: 'maybe' } }, badDecision);
    assert.equal(badDecision.statusCode, 400);
    await handler({ method: 'DELETE', url: '/api/guardian/connection', headers: {} }, badMethod);
    assert.equal(badMethod.statusCode, 405);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
