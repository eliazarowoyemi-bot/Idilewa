import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { deleteChildProfileRecord } from '../src/server/childRegistration.js';
import { GuardianConsentError } from '../src/server/guardianConsent.js';

const root = path.join(import.meta.dirname, '..');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');
const server = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const styles = readFileSync(path.join(root, 'styles.css'), 'utf8');
const router = readFileSync(path.join(root, 'api/guardian/[...path].js'), 'utf8');

function adminStub({ child, rpcResult = null, deleteError = null, retireError = null, authUsers = [] } = {}) {
  const calls = { deleted: [], consents: [], rpc: [], authDeleted: [], retired: [] };
  const admin = {
    from(table) {
      if (table === 'children') {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: child, error: null }) }) }) }),
          delete: () => ({
            eq: () => ({
              eq: async () => {
                calls.deleted.push('children');
                return { error: deleteError };
              },
            }),
          }),
          update: (values) => ({
            eq: () => ({
              eq: async () => {
                calls.retired.push(values.status);
                return { error: retireError };
              },
            }),
          }),
        };
      }
      if (table === 'parent_consents') {
        return {
          delete: () => ({
            eq: async () => {
              calls.consents.push('parent_consents');
              return { error: null };
            },
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
    rpc: async (name) => {
      calls.rpc.push(name);
      return { data: rpcResult, error: null };
    },
    auth: {
      admin: {
        listUsers: async () => ({ data: { users: authUsers }, error: null }),
        deleteUser: async (id) => { calls.authDeleted.push(id); return { error: null }; },
      },
    },
  };
  return { admin, calls };
}

test('deleting a child removes the consent row, the profile and the learner sign-in', async () => {
  const { admin, calls } = adminStub({
    child: { id: 'c1', name: 'Ayo', status: 'pending_consent', parent_user_id: 'p1' },
    authUsers: [{ id: 'u1', user_metadata: { child_id: 'c1' } }, { id: 'u2', user_metadata: { child_id: 'other' } }],
  });
  const removed = await deleteChildProfileRecord(admin, { childId: 'c1', parentUserId: 'p1' });
  assert.equal(removed.name, 'Ayo');
  assert.deepEqual(calls.consents, ['parent_consents']);
  assert.deepEqual(calls.deleted, ['children']);
  assert.deepEqual(calls.authDeleted, ['u1']);
  assert.deepEqual(calls.rpc, [], 'a pending profile has no consent to withdraw');
});

test('deleting an active profile withdraws consent first and keeps the guardian email', async () => {
  const { admin, calls } = adminStub({
    child: { id: 'c2', name: 'Temi', status: 'active', parent_user_id: 'p1' },
    rpcResult: [{ child_id: 'c2', parent_email: 'parent@example.com' }],
  });
  const removed = await deleteChildProfileRecord(admin, { childId: 'c2', parentUserId: 'p1' });
  assert.equal(removed.parentEmail, 'parent@example.com');
  assert.deepEqual(calls.rpc, ['withdraw_child_parental_consent']);
  assert.deepEqual(calls.deleted, ['children']);
});

test('a profile that is not on the account cannot be deleted', async () => {
  const { admin, calls } = adminStub({ child: null });
  await assert.rejects(
    () => deleteChildProfileRecord(admin, { childId: 'c9', parentUserId: 'p1' }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 404,
  );
  assert.deepEqual(calls.deleted, []);
});

test('a blocked row delete retires the profile so it still leaves the dashboard', async () => {
  const { admin, calls } = adminStub({
    child: { id: 'c3', name: 'Ada', status: 'active', parent_user_id: 'p1' },
    rpcResult: [{ child_id: 'c3', parent_email: 'p@example.com' }],
    deleteError: { code: '23503', message: 'foreign key violation' },
  });
  const removed = await deleteChildProfileRecord(admin, { childId: 'c3', parentUserId: 'p1' });
  assert.equal(removed.name, 'Ada');
  assert.deepEqual(calls.retired, ['deleted']);
});

test('when both the delete and the retire fail, the parent is told', async () => {
  const { admin } = adminStub({
    child: { id: 'c4', name: 'Ada', status: 'pending_consent', parent_user_id: 'p1' },
    deleteError: { message: 'nope' },
    retireError: { message: 'nope' },
  });
  await assert.rejects(
    () => deleteChildProfileRecord(admin, { childId: 'c4', parentUserId: 'p1' }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 503,
  );
});

test('the dashboard shows a delete control on every managed child card', () => {
  assert.match(page, /data-action="delete-child-profile" data-id="\$\{esc\(childId\)\}" data-name="\$\{esc\(name\)\}"/);
  assert.match(page, /Delete profile/);
  assert.match(page, /case 'delete-child-profile':/);
  assert.match(page, /openDeleteChildDialog\(\{/);
});

test('the confirmation dialog posts a real delete request', () => {
  assert.match(page, /sendParentPortalAction\('\/api\/guardian\/children', 'DELETE', \{ childId: id, delete: true \}\)/);
  assert.match(page, /Delete \$\{esc\(childName\)\}’s profile\?/);
  assert.match(page, /It cannot be undone\./);
});

test('the withdraw route can actually respond (the response helper is imported)', () => {
  assert.match(server, /sendGuardianJson,/);
  assert.match(server, /sendGuardianJson\(res, 200, \{ message, deleted: true, status: 'withdrawn' \}\)/);
  assert.match(server, /body\.delete === true/);
});

test('the guardian router lets DELETE reach the child handler', () => {
  assert.match(router, /methods: \['GET', 'POST', 'DELETE'\]/);
  assert.match(router, /children: registerChildHandler/);
});

test('the delete controls are styled and reachable by touch', () => {
  assert.match(styles, /\.family-text-link-danger \{[\s\S]*color: #b42318/);
  assert.match(styles, /\.family-button-danger \{[\s\S]*min-height: 46px/);
  assert.match(styles, /\.family-button-danger:focus-visible/);
});
