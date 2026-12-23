import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createChildSignInEmail,
  createGuardianApproval,
  createOneTimeCode,
  createPermanentCode,
  hashChildCode,
  normalizeChildCode,
  ONE_TIME_CODE_TTL_MS,
  sendChildSignInEmail,
  verifyChildAccessCode,
} from '../src/server/childAccessCodes.js';
import childCodeHandler from '../src/server/childCodeHandler.js';

process.env.GUARDIAN_TOKEN_SECRET ||= 'test-only-secret-that-is-at-least-32-characters';

function codeAdmin({ meta = {}, request = null, write = null } = {}) {
  return {
    auth: { admin: { getUserById: async () => ({ data: { user: { user_metadata: meta } } }) } },
    from(table) {
      if (write) return write(table);
      return {
        select: () => ({
          eq: () => ({
            not: () => ({
              order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: request }) }) }),
            }),
          }),
        }),
      };
    },
  };
}

test('the permanent code avoids characters a child could misread', () => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const code = createPermanentCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  }
  const oneTime = createOneTimeCode();
  assert.match(oneTime, /^\d{6}$/);
});

test('a code is hashed the same way however it is typed', () => {
  const hash = hashChildCode('ABCD2345');
  assert.equal(hashChildCode('abcd-2345'), hash);
  assert.equal(hashChildCode(' abcd 2345 '), hash);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(normalizeChildCode('ab-cd 23'), 'ABCD23');
});

test('the child receives their sign-in address, a permanent code and a one-time code', () => {
  const email = createChildSignInEmail({
    childName: 'Ayo',
    parentName: 'Bisi Okafor',
    signInEmail: 'ayo.learner@example.com',
    permanentCode: 'ABCD2345',
    oneTimeCode: '123456',
    oneTimeExpiresAt: new Date(Date.now() + ONE_TIME_CODE_TTL_MS).toISOString(),
    origin: 'https://idilewa.com',
  });
  assert.equal(email.subject, 'Your Idilewa sign-in codes');
  for (const body of [email.text, email.html]) {
    assert.match(body, /ABCD-2345/);
    assert.match(body, /123456/);
    assert.match(body, /ayo\.learner@example\.com/);
    assert.match(body, /idilewa\.com\/learner-login/);
  }
  assert.match(email.text, /permanent code does not expire/i);
});

test('the codes are emailed to the child’s own address', async () => {
  const sent = [];
  await sendChildSignInEmail({
    send: async (message) => sent.push(message),
    childName: 'Ayo',
    parentName: 'Bisi Okafor',
    signInEmail: 'ayo.learner@example.com',
    permanentCode: 'ABCD2345',
    oneTimeCode: '123456',
    oneTimeExpiresAt: new Date(Date.now() + ONE_TIME_CODE_TTL_MS).toISOString(),
    origin: 'https://idilewa.com',
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'ayo.learner@example.com');
});

test('an account with no codes is never blocked at sign-in', async () => {
  const result = await verifyChildAccessCode(codeAdmin(), {
    userId: 'child-1',
    email: 'ayo.learner@example.com',
    code: '',
  });
  assert.deepEqual(result, { required: false, valid: true, kind: '' });
});

test('the one-time code works once and stops working when it expires', async () => {
  const oneTimeCode = createOneTimeCode();
  const live = await verifyChildAccessCode(codeAdmin({
    meta: {
      child_one_time_code_hash: hashChildCode(oneTimeCode),
      child_one_time_code_expires_at: new Date(Date.now() + 60_000).toISOString(),
    },
  }), { userId: 'child-1', email: 'ayo.learner@example.com', code: oneTimeCode });
  assert.deepEqual(live, { required: true, valid: true, kind: 'one-time' });

  const expired = await verifyChildAccessCode(codeAdmin({
    meta: {
      child_one_time_code_hash: hashChildCode(oneTimeCode),
      child_one_time_code_expires_at: new Date(Date.now() - 60_000).toISOString(),
    },
  }), { userId: 'child-1', email: 'ayo.learner@example.com', code: oneTimeCode });
  assert.deepEqual(expired, { required: true, valid: false, kind: '' });
});

test('the one-time code is retired the moment it is used', async () => {
  const oneTimeCode = createOneTimeCode();
  const retired = [];
  const admin = codeAdmin({
    meta: {
      child_one_time_code_hash: hashChildCode(oneTimeCode),
      child_one_time_code_expires_at: new Date(Date.now() + 60_000).toISOString(),
    },
  });
  admin.auth.admin.updateUserById = async (userId, payload) => {
    retired.push({ userId, payload });
    return { data: {}, error: null };
  };
  await verifyChildAccessCode(admin, { userId: 'child-1', email: 'ayo.learner@example.com', code: oneTimeCode });
  assert.equal(retired.length, 1);
  assert.equal(retired[0].userId, 'child-1');
  assert.equal(retired[0].payload.user_metadata.child_one_time_code_hash, '');
});

test('the permanent code keeps working and a wrong code is refused', async () => {
  const permanentCode = createPermanentCode();
  const admin = codeAdmin({
    request: {
      id: 'approval-1',
      access_code_hash: hashChildCode(permanentCode),
      access_code_expires_at: new Date(Date.now() + 1_000_000).toISOString(),
    },
  });
  const accepted = await verifyChildAccessCode(admin, {
    userId: 'child-1',
    email: 'ayo.learner@example.com',
    code: permanentCode,
  });
  assert.deepEqual(accepted, { required: true, valid: true, kind: 'permanent' });

  const refused = await verifyChildAccessCode(admin, {
    userId: 'child-1',
    email: 'ayo.learner@example.com',
    code: 'ZZZZ9999',
  });
  assert.deepEqual(refused, { required: true, valid: false, kind: '' });
});

test('the approval record the trigger reads is written as already approved', async () => {
  const rows = [];
  const admin = codeAdmin({
    write: () => ({
      insert: (row) => {
        rows.push(row);
        return { select: () => ({ single: async () => ({ data: { id: 'approval-1' }, error: null }) }) };
      },
    }),
  });
  const approval = await createGuardianApproval(admin, {
    childEmail: 'ayo.learner@example.com',
    parentEmail: 'parent@example.com',
    learnerAlias: 'Ayo',
    parentUserId: 'parent-1',
  });
  assert.equal(approval.id, 'approval-1');
  assert.match(approval.permanentCode, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'approved');
  assert.equal(rows[0].learner_alias, 'Ayo');
  assert.equal(rows[0].access_code_hash, hashChildCode(approval.permanentCode));
  assert.ok(Date.parse(rows[0].request_expires_at) > Date.now());
});

test('the code endpoint only accepts a POST', async () => {
  const response = {
    statusCode: 0,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await childCodeHandler({ method: 'GET', headers: {} }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'POST');
});
