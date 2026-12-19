import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { confirmParentConsent } from '../src/server/childRegistration.js';

const source = await readFile(new URL('../src/server/childRegistration.js', import.meta.url), 'utf8');
const token = 'a'.repeat(43);

function fakeAdmin({ rpcData = null, rpcError = null, consentStatus = 'pending' } = {}) {
  const calls = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: rpcData, error: rpcError };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: consentStatus ? { status: consentStatus } : null, error: null }),
        }),
      }),
    }),
  };
}

test('opening a consent link records consent without another form step', async () => {
  const previousSecret = process.env.GUARDIAN_TOKEN_SECRET;
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  try {
    const admin = fakeAdmin({
      rpcData: [{ child_id: 'child-1', parent_email: 'parent@example.com', child_name: 'Adé' }],
    });
    const result = await confirmParentConsent(admin, token);

    assert.equal(admin.calls[0].name, 'confirm_child_parental_consent');
    assert.match(admin.calls[0].args.p_token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(admin.calls[0].args.p_token_hash, token);
    assert.equal(result.confirmed.child_name, 'Adé');
    assert.equal(result.alreadyVerified, undefined);
  } finally {
    if (previousSecret === undefined) delete process.env.GUARDIAN_TOKEN_SECRET;
    else process.env.GUARDIAN_TOKEN_SECRET = previousSecret;
  }
});

test('a used consent link reports the profile as already confirmed', async () => {
  const previousSecret = process.env.GUARDIAN_TOKEN_SECRET;
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  try {
    const admin = fakeAdmin({ rpcData: [], consentStatus: 'verified' });
    assert.deepEqual(await confirmParentConsent(admin, token), { alreadyVerified: true });
  } finally {
    if (previousSecret === undefined) delete process.env.GUARDIAN_TOKEN_SECRET;
    else process.env.GUARDIAN_TOKEN_SECRET = previousSecret;
  }
});

test('an expired consent link is rejected and a database error is reported', async () => {
  const previousSecret = process.env.GUARDIAN_TOKEN_SECRET;
  process.env.GUARDIAN_TOKEN_SECRET = 'test-only-secret-that-is-at-least-32-characters';
  try {
    await assert.rejects(
      confirmParentConsent(fakeAdmin({ rpcData: [] }), token),
      (error) => error.statusCode === 410,
    );
    await assert.rejects(
      confirmParentConsent(fakeAdmin({ rpcData: null, rpcError: new Error('down') }), token),
      (error) => error.statusCode === 503,
    );
  } finally {
    if (previousSecret === undefined) delete process.env.GUARDIAN_TOKEN_SECRET;
    else process.env.GUARDIAN_TOKEN_SECRET = previousSecret;
  }
});

test('the consent page confirms on click and the handler has its Supabase client', () => {
  assert.match(source, /import \{\n  createApprovalToken,\n  createGuardianAdmin,/);
  assert.match(source, /export async function consentConfirmationHandler/);
  assert.match(source, /const \{ confirmed, alreadyVerified \} = await confirmParentConsent\(admin, token\);/);
  assert.doesNotMatch(source, /renderConsentReview/);
  assert.doesNotMatch(source, /name="authority"/);
  assert.doesNotMatch(source, /name="privacyReviewed"/);
  assert.match(source, /createFamilyVerificationEmail\(\{ parentName, childName, verifyUrl: consentUrl \}\)/);
});
