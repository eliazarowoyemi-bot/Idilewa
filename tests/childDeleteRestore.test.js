import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { restoreChildProfile } from '../src/server/childRegistration.js';
import { assertChildProfileActive, childIdForUser } from '../src/server/childAccess.js';

const root = path.join(import.meta.dirname, '..');
const registration = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const parentDashboard = readFileSync(path.join(root, 'src/server/dashboardParent.js'), 'utf8');
const learnerDashboard = readFileSync(path.join(root, 'src/server/dashboardChild.js'), 'utf8');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');

const CHILD_ID = '11111111-2222-4333-8444-555555555555';

function adminStub({ child = null, consent = null, learnerId = 'learner-1', updateError = null } = {}) {
  const calls = [];
  const builder = (table) => {
    const filters = {};
    const chain = {
      select: () => chain,
      eq: (column, value) => {
        filters[column] = value;
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: table === 'children' ? child : consent, error: null }),
      update: (values) => {
        calls.push({ table, op: 'update', values });
        return chain;
      },
      then: (resolve) => resolve({ data: null, error: updateError }),
    };
    return chain;
  };
  return {
    calls,
    from: (table) => builder(table),
    auth: {
      admin: {
        listUsers: async () => ({
          data: { users: [{ id: learnerId, user_metadata: { child_id: CHILD_ID } }] },
          error: null,
        }),
        updateUserById: async (id, attributes) => {
          calls.push({ table: 'auth', op: 'updateUserById', id, attributes });
          return { data: {}, error: null };
        },
      },
    },
  };
}

test('restoring a deleted profile reactivates the child, the consent and the sign-in', async () => {
  const admin = adminStub({
    child: { id: CHILD_ID, name: 'Adé', status: 'withdrawn' },
    consent: { id: 'consent-1', parent_email: 'parent@example.com' },
  });
  const restored = await restoreChildProfile(admin, { childId: CHILD_ID, parentUserId: 'parent-1' });

  assert.equal(restored.name, 'Adé');
  assert.equal(restored.parentEmail, 'parent@example.com');
  const consentUpdate = admin.calls.find((call) => call.table === 'parent_consents' && call.op === 'update');
  assert.equal(consentUpdate.values.status, 'verified');
  assert.equal(consentUpdate.values.withdrawn_at, null);
  const childUpdate = admin.calls.find((call) => call.table === 'children' && call.op === 'update');
  assert.equal(childUpdate.values.status, 'active');
  const unban = admin.calls.find((call) => call.table === 'auth');
  assert.equal(unban.id, 'learner-1');
  assert.equal(unban.attributes.ban_duration, 'none');
});

test('an already active profile is left alone apart from unblocking the sign-in', async () => {
  const admin = adminStub({ child: { id: CHILD_ID, name: 'Adé', status: 'active' } });
  const restored = await restoreChildProfile(admin, { childId: CHILD_ID, parentUserId: 'parent-1' });

  assert.equal(restored.alreadyActive, true);
  assert.equal(admin.calls.filter((call) => call.op === 'update').length, 0);
  assert.equal(admin.calls.find((call) => call.table === 'auth').attributes.ban_duration, 'none');
});

test('a profile still waiting for consent cannot be restored, and a stranger profile is refused', async () => {
  await assert.rejects(
    restoreChildProfile(adminStub({ child: { id: CHILD_ID, name: 'Adé', status: 'pending_consent' } }), {
      childId: CHILD_ID,
      parentUserId: 'parent-1',
    }),
    (error) => error.statusCode === 409,
  );
  await assert.rejects(
    restoreChildProfile(adminStub({ child: null }), { childId: CHILD_ID, parentUserId: 'parent-1' }),
    (error) => error.statusCode === 404,
  );
});

test('a deleted profile without a consent record cannot be restored', async () => {
  await assert.rejects(
    restoreChildProfile(adminStub({ child: { id: CHILD_ID, name: 'Adé', status: 'withdrawn' }, consent: null }), {
      childId: CHILD_ID,
      parentUserId: 'parent-1',
    }),
    (error) => error.statusCode === 409 && /consent record/i.test(error.message),
  );
});

test('the learner API refuses a deleted profile even with a live session', async () => {
  const user = { id: 'learner-1', user_metadata: { child_id: CHILD_ID } };
  assert.equal(childIdForUser(user), CHILD_ID);
  assert.equal(childIdForUser({ id: 'adult-1', user_metadata: {} }), '');

  const active = adminStub({ child: { status: 'active' } });
  await assert.doesNotReject(assertChildProfileActive(active, user));

  const deleted = adminStub({ child: { status: 'withdrawn' } });
  await assert.rejects(
    assertChildProfileActive(deleted, user),
    (error) => error.statusCode === 403 && /restore/i.test(error.message),
  );

  const missing = adminStub({ child: null });
  await assert.rejects(assertChildProfileActive(missing, user), (error) => error.statusCode === 403);

  // Learners without a guardian-managed profile (adults, claimed learners) are untouched.
  await assert.doesNotReject(assertChildProfileActive(missing, { id: 'adult-1', user_metadata: {} }));
});

test('deleting a profile blocks the learner sign-in and keeps it restorable', () => {
  assert.match(registration, /const signInBlocked = await setChildSignInBlocked\(admin, body\.childId, true\);/);
  assert.match(registration, /ban_duration: blocked \? '876000h' : 'none'/);
  assert.match(registration, /if \(body\.action === 'restore'\) \{/);
  assert.match(registration, /export async function restoreChildProfile/);
  assert.match(learnerDashboard, /await assertChildProfileActive\(admin, user\);/);
});

test('the parent dashboard lists deleted profiles so they can be restored', () => {
  assert.match(parentDashboard, /\.in\('status', \['pending_consent', 'active', 'withdrawn'\]\)/);
  assert.match(page, /data-action="restore-child-profile" data-id="\$\{esc\(childId\)\}"/);
  assert.match(page, /data-action="delete-child-access" data-id="\$\{esc\(childId\)\}"/);
  assert.match(page, /case 'restore-child-profile':/);
  assert.match(page, /case 'delete-child-access':/);
  assert.match(page, /sendParentPortalAction\('\/api\/guardian\/children', 'POST', \{ action: 'restore', childId \}\)/);
  assert.match(page, /Sign-in paused/);
});
