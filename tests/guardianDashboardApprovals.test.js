import assert from 'node:assert/strict';
import test from 'node:test';
import parentDashboardHandler from '../src/server/dashboardParent.js';
import guardianApproveHandler from '../src/server/guardianApproveHandler.js';
import guardianRequestHandler from '../src/server/guardianRequestHandler.js';
import { hashGuardianValue } from '../src/server/guardianConsent.js';

const parentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const requestId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockBackendFetch({ failBrevo = false, approvalRows = [] } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  const sentEmails = [];
  let sentEmail;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === '/auth/v1/user') {
      return jsonResponse({
        id: parentId,
        email: 'parent@example.com',
        email_confirmed_at: '2026-01-01T00:00:00.000Z',
      });
    }
    if (url.pathname === '/rest/v1/profiles' && url.searchParams.get('role')?.includes('educator')) {
      return jsonResponse([{
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        name: 'Tutor Amina',
        role: 'educator',
        bio: 'Patient Yoruba tutor.',
        teaching_focus: 'Yorùbá tones',
        teaching_language: 'yoruba',
        profile_avatar_path: null,
        avatar_url: null,
      }]);
    }
    if (url.pathname === '/rest/v1/profiles') {
      return jsonResponse({
        id: parentId,
        email: 'parent@example.com',
        name: 'Parent',
        role: 'parent',
        points: 0,
        streak: 0,
        parent_consent_request_id: null,
      });
    }
    if (url.pathname === '/rest/v1/children') return jsonResponse([]);
    if (url.pathname === '/rest/v1/subscriptions' || url.pathname === '/rest/v1/payments') return jsonResponse([]);
    if (url.pathname === '/rest/v1/educator_connection_requests') return jsonResponse([]);
    if (url.pathname === '/rest/v1/progress' || url.pathname === '/rest/v1/code_submissions' || url.pathname === '/rest/v1/voice_submissions') return jsonResponse([]);
    if (url.pathname === '/rest/v1/rpc/guardian_rate_limit') return jsonResponse(true);
    if (url.pathname === '/rest/v1/guardian_access_requests' && init.method === 'POST') {
      return jsonResponse({ id: requestId }, 201);
    }
    if (url.pathname === '/rest/v1/guardian_access_requests') {
      const selection = url.searchParams.get('select') || '';
      if (selection.includes('approval_token_hash')) {
        return jsonResponse({
          id: requestId,
          child_email: 'learner@example.com',
          learner_alias: 'Learner',
          tutor_id: null,
          approval_token_hash: 'a'.repeat(64),
          status: 'pending',
          code_sent_at: null,
        });
      }
      if (selection.includes('child_email')) return jsonResponse(approvalRows);
      if (init.method === 'GET') return jsonResponse([]);
      return jsonResponse([]);
    }
    if (url.pathname === '/rest/v1/rpc/issue_guardian_access_code') {
      const body = JSON.parse(init.body);
      assert.equal(body.p_token_hash, 'a'.repeat(64));
      assert.match(body.p_code_hash, /^[a-f0-9]{64}$/);
      return jsonResponse([{
        id: requestId,
        child_email: 'learner@example.com',
        learner_alias: 'Learner',
        tutor_id: null,
      }]);
    }
    if (url.hostname === 'api.brevo.com' && url.pathname === '/v3/smtp/email') {
      sentEmail = JSON.parse(init.body);
      sentEmails.push(sentEmail);
      if (failBrevo) return jsonResponse({ message: 'provider unavailable' }, 503);
      return jsonResponse({ messageId: 'test-message-id' }, 201);
    }
    if (url.pathname === '/rest/v1/rpc/mark_guardian_access_code_sent') return jsonResponse(true);
    throw new Error(`Unexpected mocked request: ${url.pathname}`);
  };
  return {
    calls,
    sentEmails,
    get sentEmail() {
      return sentEmail;
    },
    restore() {
      globalThis.fetch = previousFetch;
    },
  };
}

function withTestSecrets() {
  const names = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'GUARDIAN_TOKEN_SECRET', 'APP_BASE_URL'];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SECRET_KEY = 'test-service-role-key';
  process.env.GUARDIAN_TOKEN_SECRET = 'test-guardian-secret-that-is-long-enough';
  process.env.APP_BASE_URL = 'https://idilewa.com/';
  return () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

test('authenticated parent approval emails the one-time code only to the requested child', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await parentDashboardHandler({
      method: 'POST',
      headers: { authorization: 'Bearer test.session.token' },
      body: {
        action: 'approve-guardian-request',
        guardianRequestId: requestId,
        authority: true,
        accountConsent: true,
        privacyReviewed: true,
      },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.message, 'Approval confirmed. A one-time sign-up code was emailed to learner@example.com and your parent account.');
    assert.doesNotMatch(JSON.stringify(response.body), /\b\d{6}\b/);
    assert.deepEqual(backend.sentEmails[0].to, [{ email: 'learner@example.com' }]);
    assert.deepEqual(backend.sentEmails[1].to, [{ email: 'parent@example.com' }]);
    assert.match(backend.sentEmail.textContent, /\b\d{6}\b/);
    assert.equal(backend.sentEmails[1].subject, 'Welcome to Ìdíléwa! Your child’s login code is ready 🎉');
    assert.match(backend.sentEmails[1].textContent, /^Hello Parent,\n\nWelcome to Ìdíléwa/);
    const childCode = backend.sentEmails[0].textContent.match(/code is (\d{6})\./)?.[1];
    assert.ok(childCode);
    assert.match(backend.sentEmails[1].textContent, new RegExp(`\\n\\n${childCode}\\n\\n`));
    const scopedRequest = backend.calls.find(({ url }) => url.pathname === '/rest/v1/guardian_access_requests');
    assert.equal(scopedRequest.url.searchParams.get('parent_email'), 'eq.parent@example.com');
    assert.equal(scopedRequest.url.searchParams.get('id'), `eq.${requestId}`);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian approval sends the requested welcome template to the parent', async () => {
  const restoreSecrets = withTestSecrets();
  const previousFetch = globalThis.fetch;
  const sentEmails = [];
  const approvalToken = 'a'.repeat(40);
  const tokenHash = hashGuardianValue(approvalToken);
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/rest/v1/guardian_access_requests') {
      return jsonResponse({
        id: requestId,
        learner_alias: 'Learner',
        tutor_id: null,
        status: 'pending',
        code_sent_at: null,
        parent_email: 'parent@example.com',
        child_email: 'learner@example.com',
      });
    }
    if (url.pathname === '/rest/v1/rpc/guardian_rate_limit') return jsonResponse(true);
    if (url.pathname === '/rest/v1/rpc/issue_guardian_access_code') {
      const body = JSON.parse(init.body);
      assert.equal(body.p_token_hash, tokenHash);
      return jsonResponse([{
        id: requestId,
        child_email: 'learner@example.com',
        parent_email: 'parent@example.com',
      }]);
    }
    if (url.pathname === '/rest/v1/profiles') {
      return jsonResponse({ name: 'Parent' });
    }
    if (url.hostname === 'api.brevo.com' && url.pathname === '/v3/smtp/email') {
      sentEmails.push(JSON.parse(init.body));
      return jsonResponse({ messageId: 'test-message-id' }, 201);
    }
    if (url.pathname === '/rest/v1/rpc/mark_guardian_access_code_sent') return jsonResponse(true);
    throw new Error(`Unexpected mocked request: ${url.pathname}`);
  };

  try {
    const response = createResponse();
    await guardianApproveHandler({
      method: 'POST',
      headers: {},
      body: {
        token: approvalToken,
        authority: 'yes',
        accountConsent: 'yes',
        privacyReviewed: 'yes',
      },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(sentEmails[1].to, [{ email: 'parent@example.com' }]);
    assert.equal(sentEmails[1].subject, 'Welcome to Ìdíléwa! Your child’s login code is ready 🎉');
    assert.match(sentEmails[1].textContent, /^Hello Parent,\n\nWelcome to Ìdíléwa/);
  } finally {
    globalThis.fetch = previousFetch;
    restoreSecrets();
  }
});

test('parent dashboard lists only active requests owned by the authenticated parent without exposing token hashes', async () => {
  const restoreSecrets = withTestSecrets();
  const requestedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const backend = mockBackendFetch({
    approvalRows: [{
      id: requestId,
      child_email: 'learner@example.com',
      learner_alias: 'Learner',
      tutor_id: null,
      status: 'pending',
      code_sent_at: null,
      created_at: requestedAt,
      request_expires_at: expiresAt,
    }],
  });
  const response = createResponse();
  try {
    await parentDashboardHandler({
      method: 'GET',
      headers: { authorization: 'Bearer test.session.token' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.guardianApprovals, [{
      id: requestId,
      childEmail: 'learner@example.com',
      learnerAlias: 'Learner',
      tutorRequested: false,
      retry: false,
      requestedAt,
      expiresAt,
    }]);
    assert.doesNotMatch(JSON.stringify(response.body), /approval_token_hash|access_code_hash|token/i);
    const pendingQuery = backend.calls.find(({ url }) =>
      url.pathname === '/rest/v1/guardian_access_requests'
      && url.searchParams.get('select')?.includes('child_email'));
    assert.equal(pendingQuery.url.searchParams.get('parent_email'), 'eq.parent@example.com');
    assert.match(pendingQuery.url.searchParams.get('or'), /status\.eq\.pending/);
    assert.equal(pendingQuery.url.searchParams.get('request_expires_at')?.startsWith('gt.'), true);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('parent dashboard shows registered tutors with their bio so a family can see who teaches', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await parentDashboardHandler({
      method: 'GET',
      headers: { authorization: 'Bearer test.session.token' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.tutors, [], 'nothing is connected yet');
    assert.deepEqual(response.body.tutorDirectory, [{
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      name: 'Tutor Amina',
      bio: 'Patient Yoruba tutor.',
      teachingFocus: 'Yorùbá tones',
      teachingLanguage: 'yoruba',
      avatarUrl: null,
    }]);

    const directoryQuery = backend.calls.find(({ url }) =>
      url.pathname === '/rest/v1/profiles' && url.searchParams.get('role')?.includes('educator'));
    assert.equal(directoryQuery.url.searchParams.get('tutor_directory_listed'), 'eq.true');
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('guardian request cannot be approved without every required consent confirmation', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch();
  const response = createResponse();
  try {
    await parentDashboardHandler({
      method: 'POST',
      headers: { authorization: 'Bearer test.session.token' },
      body: {
        action: 'approve-guardian-request',
        guardianRequestId: requestId,
        authority: true,
        accountConsent: false,
        privacyReviewed: true,
      },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.equal(response.body.error, 'Confirm each required guardian approval before continuing.');
    assert.equal(backend.calls.some(({ url }) => url.pathname === '/rest/v1/guardian_access_requests'), false);
    assert.equal(backend.sentEmail, undefined);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});

test('child request remains visible in the parent dashboard if the notification email fails', async () => {
  const restoreSecrets = withTestSecrets();
  const backend = mockBackendFetch({ failBrevo: true });
  const response = createResponse();
  try {
    await guardianRequestHandler({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: {
        childEmail: 'learner@example.com',
        parentEmail: 'parent@example.com',
        learnerAlias: 'Learner',
      },
    }, response);

    assert.equal(response.statusCode, 202);
    assert.equal(response.body.parentEmailSent, false);
    assert.match(response.body.message, /sign in and review it in their dashboard/);
    assert.equal(backend.calls.some(({ url, init }) =>
      url.pathname === '/rest/v1/guardian_access_requests' && init.method === 'DELETE'), false);
  } finally {
    backend.restore();
    restoreSecrets();
  }
});
