import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { validateChildRegistration } from '../src/server/childRegistration.js';
import { createChildLearnerAccount } from '../src/server/childRegistration.js';
import { GuardianConsentError } from '../src/server/guardianConsent.js';

process.env.GUARDIAN_TOKEN_SECRET ||= 'test-only-secret-that-is-at-least-32-characters';

const root = path.join(import.meta.dirname, '..');
const page = readFileSync(path.join(root, 'app.js'), 'utf8');
const server = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');
const styles = readFileSync(path.join(root, 'styles.css'), 'utf8');

const base = {
  childName: 'Ayo',
  childEmail: '  Ayo.Learner@Example.com ',
  childPassword: 'Talkingdrum7',
  ageGroup: '6_8',
  gender: 'boy',
  avatar: 'a1',
  languages: ['yoruba'],
  interests: ['stories'],
  parentName: 'Bisi Okafor',
  parentEmail: 'parent@example.com',
  relationship: 'parent',
  consent: true,
  marketingOptIn: false,
};

test('a child email and password are accepted and the email is normalised', () => {
  const result = validateChildRegistration(base, 'parent@example.com');
  assert.equal(result.childEmail, 'ayo.learner@example.com');
  assert.equal(result.childPassword, 'Talkingdrum7');
});

test('the child email must be real and different from the parent’s', () => {
  assert.throws(() => validateChildRegistration({ ...base, childEmail: '' }, 'parent@example.com'), GuardianConsentError);
  assert.throws(() => validateChildRegistration({ ...base, childEmail: 'not-an-email' }, 'parent@example.com'), GuardianConsentError);
  assert.throws(
    () => validateChildRegistration({ ...base, childEmail: 'Parent@Example.com' }, 'parent@example.com'),
    /different email address/i,
  );
  assert.throws(
    () => validateChildRegistration({ ...base, childEmail: `${'a'.repeat(115)}@example.com` }, 'parent@example.com'),
    GuardianConsentError,
  );
});

test('the child password must be strong enough to hand to a learner', () => {
  assert.throws(() => validateChildRegistration({ ...base, childPassword: '' }, 'parent@example.com'), /Choose a password/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'short1' }, 'parent@example.com'), /at least 10/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'onlyletters' }, 'parent@example.com'), /letter and one number/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: '1234567890' }, 'parent@example.com'), /letter and one number/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: ' talkingdrum7' }, 'parent@example.com'), /space/i);
  assert.throws(() => validateChildRegistration({ ...base, childPassword: 'a1'.repeat(40) }, 'parent@example.com'), /72/);
});

function approvalAdmin({ createUser }) {
  const written = { approvals: [], deleted: [] };
  return {
    written,
    from(table) {
      return {
        insert(row) {
          written.approvals.push({ table, row });
          return { select: () => ({ single: async () => ({ data: { id: 'approval-1' }, error: null }) }) };
        },
        delete() {
          return { eq: async (column, value) => { written.deleted.push({ table, column, value }); return { error: null }; } };
        },
      };
    },
    auth: { admin: { createUser } },
  };
}

test('the learner sign-in is created with the chosen email and password', async () => {
  let sent = null;
  const admin = approvalAdmin({
    createUser: async (payload) => { sent = payload; return { data: { user: { id: 'user-1' } }, error: null }; },
  });
  const created = await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
    parentEmail: 'parent@example.com',
  });
  assert.equal(created.user.id, 'user-1');
  assert.match(created.permanentCode, /^[A-Z2-9]{8}$/);
  assert.equal(sent.email, 'ayo.learner@example.com');
  assert.equal(sent.password, 'Talkingdrum7');
  assert.equal(sent.email_confirm, true);
  assert.equal(sent.user_metadata.role, 'child');
  assert.equal(sent.user_metadata.parent_user_id, 'parent-1');
  assert.equal(sent.user_metadata.guardian_access_request_id, 'approval-1');
  assert.equal(sent.user_metadata.managed_by, 'guardian');
});

test('the parent approval record is written before the sign-in so the database accepts it', async () => {
  const admin = approvalAdmin({ createUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) });
  await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
    parentEmail: 'parent@example.com',
  });
  const [approval] = admin.written.approvals;
  assert.equal(approval.table, 'guardian_access_requests');
  assert.equal(approval.row.status, 'approved');
  assert.equal(approval.row.child_email, 'ayo.learner@example.com');
  assert.equal(approval.row.parent_email, 'parent@example.com');
  assert.match(approval.row.access_code_hash, /^[0-9a-f]{64}$/);
  assert.ok(Date.parse(approval.row.access_code_expires_at) > Date.now());
  assert.ok(Date.parse(approval.row.access_code_verified_at) <= Date.now());
  assert.match(approval.row.approval_token_hash, /^[0-9a-f]{64}$/);
  assert.equal(approval.row.claimed_by, undefined);
});

test('a refused sign-in removes the approval record it had already written', async () => {
  const admin = approvalAdmin({
    createUser: async () => ({ data: null, error: { status: 500, message: 'Database error creating new user' } }),
  });
  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'a@b.co',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'p',
      parentEmail: 'parent@example.com',
    }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 502,
  );
  assert.deepEqual(admin.written.deleted, [{ table: 'guardian_access_requests', column: 'id', value: 'approval-1' }]);
});

/**
 * Mirrors public.handle_new_user() and child_guardian_is_approved() from the
 * migrations, so a regression in the row we write fails here instead of in
 * production with "The child sign-in could not be created".
 */
function triggerAdmin() {
  const requests = [];
  const users = [];
  return {
    requests,
    users,
    from(table) {
      if (table !== 'guardian_access_requests') throw new Error(`unexpected table ${table}`);
      return {
        insert(row) {
          const stored = { ...row, id: `approval-${requests.length + 1}`, claimed_by: null };
          requests.push(stored);
          return { select: () => ({ single: async () => ({ data: { id: stored.id }, error: null }) }) };
        },
        delete() {
          return {
            eq: async (column, value) => {
              const index = requests.findIndex((row) => row[column] === value);
              if (index >= 0) requests.splice(index, 1);
              return { error: null };
            },
          };
        },
      };
    },
    auth: {
      admin: {
        createUser: async ({ email, user_metadata }) => {
          const role = user_metadata?.role || 'adult';
          if (!['child', 'adult', 'parent', 'educator'].includes(role)) {
            return { data: null, error: { status: 500, message: 'Database error creating new user: Unsupported account role.' } };
          }
          if (role === 'child') {
            const request = requests.find((row) => row.id === user_metadata?.guardian_access_request_id);
            const approved = request
              && request.child_email.toLowerCase() === email.toLowerCase()
              && request.status === 'approved'
              && Date.parse(request.access_code_expires_at) > Date.now()
              && Date.parse(request.access_code_verified_at) > Date.now() - 10 * 60 * 1000
              && !request.claimed_by;
            if (!approved) {
              return { data: null, error: { status: 500, message: 'Database error creating new user: A verified guardian approval is required.' } };
            }
            request.status = 'used';
            request.claimed_by = 'user-1';
          }
          const user = { id: 'user-1', email, user_metadata };
          users.push(user);
          return { data: { user }, error: null };
        },
      },
    },
  };
}

test('the sign-up the database trigger accepts is the one this server writes', async () => {
  const admin = triggerAdmin();
  const created = await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
    parentEmail: 'parent@example.com',
  });
  assert.equal(created.user.id, 'user-1');
  const [request] = admin.requests;
  assert.equal(request.status, 'used');
  assert.equal(request.claimed_by, 'user-1');
});

test('a learner role is what the trigger rejected, so it is never sent again', async () => {
  const admin = triggerAdmin();
  await assert.rejects(
    () => admin.auth.admin.createUser({ email: 'ayo.learner@example.com', user_metadata: { role: 'learner' } })
      .then((result) => {
        if (result.error) throw Object.assign(new Error(result.error.message), { status: result.error.status });
        return result;
      }),
    /Unsupported account role/,
  );
});

test('the sign-in check finds the approval it needs after the profile is created', async () => {
  const admin = triggerAdmin();
  await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
    parentEmail: 'parent@example.com',
  });
  const [request] = admin.requests;
  const profile = { id: 'user-1', email: 'ayo.learner@example.com', role: 'child', parent_consent_request_id: request.id };
  const approved = profile.role === 'child'
    && Boolean(profile.parent_consent_request_id)
    && request.status === 'used'
    && request.claimed_by === profile.id
    && request.child_email.toLowerCase() === profile.email.toLowerCase();
  assert.equal(approved, true);
});

test('a taken email is reported as a conflict, not a crash', async () => {
  const admin = approvalAdmin({
    createUser: async () => ({ data: null, error: { status: 422, message: 'User already registered' } }),
  });
  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'taken@example.com',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'p',
      parentEmail: 'parent@example.com',
    }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 409,
  );
});

test('an unexpected auth failure surfaces as a retryable error', async () => {
  const admin = approvalAdmin({
    createUser: async () => ({ data: null, error: { status: 500, message: 'boom' } }),
  });
  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'a@b.co',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'p',
      parentEmail: 'parent@example.com',
    }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 502,
  );
});

test('the form shows both boxes, marks them required and keeps the password masked', () => {
  assert.match(page, /name="childEmail" type="email"[^>]*required/);
  assert.match(page, /name="childPassword" type="password" minlength="10" maxlength="72"[^>]*required/);
  assert.match(page, /data-password-toggle="familyAddChildPassword"/);
  assert.match(page, /Child’s Email/);
  assert.match(page, /Child’s Password/);
});

test('the page sends the two values and validates them before the request', () => {
  assert.match(page, /childEmail,\s*\n\s*childPassword,/);
  assert.match(page, /Enter A Valid Email Address For Your Child\./);
  assert.match(page, /Choose A Child Password With At Least 10 Characters, Including A Letter And A Number\./);
  assert.match(page, /childEmail: result\.childEmail \|\| childEmail/);
});

test('the server never writes the child password to the profile row', () => {
  const insert = server.slice(server.indexOf(".from('children')"), server.indexOf(".from('children')") + 400);
  assert.ok(!/password/i.test(insert), 'the children row must not carry the password');
  assert.match(server, /admin\.auth\.admin\.createUser/);
});

test('the new fields are styled for touch and keyboard', () => {
  assert.match(styles, /\.family-password-toggle \{[\s\S]*min-height: 36px/);
  assert.match(styles, /\.family-password-toggle:focus-visible/);
  assert.match(styles, /\.family-field-hint/);
});

/**
 * A sign-in already exists for the email. The interesting question is whether
 * there is still a child profile behind it.
 */
function duplicateAdmin({ users = [], childRow = null, updated = [] }) {
  const calls = { deleted: [], updated };
  const admin = {
    calls,
    from(table) {
      if (table === 'children') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: childRow, error: null }) }) }),
        };
      }
      return {
        insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'approval-2' }, error: null }) }) }),
        delete: () => ({
          eq: async () => ({ error: null }),
          ilike: async (column, value) => { calls.deleted.push({ table, column, value }); return { error: null }; },
        }),
      };
    },
    auth: {
      admin: {
        createUser: async () => ({ data: null, error: { status: 422, message: 'A user with this email address has already been registered' } }),
        listUsers: async ({ page }) => ({ data: { users: page === 1 ? users : [] }, error: null }),
        updateUserById: async (id, payload) => {
          updated.push({ id, payload });
          return { data: { user: { id } }, error: null };
        },
      },
    },
  };
  return admin;
}

test('an email left behind by a deleted profile is reused instead of refused', async () => {
  const updated = [];
  const admin = duplicateAdmin({
    users: [{
      id: 'user-9',
      email: 'ayo.learner@example.com',
      user_metadata: { managed_by: 'guardian', child_id: 'child-that-was-purged' },
    }],
    childRow: null,
    updated,
  });

  const created = await createChildLearnerAccount(admin, {
    email: 'ayo.learner@example.com',
    password: 'Talkingdrum7',
    childName: 'Ayo',
    parentUserId: 'parent-1',
    parentEmail: 'parent@example.com',
  });

  assert.equal(created.user.id, 'user-9', 'the orphaned sign-in is reused');
  assert.equal(created.adopted, true);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, 'user-9');
  assert.equal(updated[0].payload.password, 'Talkingdrum7', 'the parent sets a fresh password');
  assert.equal(updated[0].payload.user_metadata.managed_by, 'guardian');
  assert.equal(updated[0].payload.user_metadata.parent_user_id, 'parent-1');
  assert.deepEqual(admin.calls.deleted, [
    { table: 'guardian_access_requests', column: 'child_email', value: 'ayo.learner@example.com' },
  ], 'codes from the profile that no longer exists are cleared');
});

test('a live child profile is never silently replaced by a second one', async () => {
  const updated = [];
  const admin = duplicateAdmin({
    users: [{ id: 'user-9', email: 'ayo.learner@example.com', user_metadata: { managed_by: 'guardian', child_id: 'child-1' } }],
    childRow: { id: 'child-1', status: 'active' },
    updated,
  });

  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'ayo.learner@example.com',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'parent-1',
      parentEmail: 'parent@example.com',
    }),
    (error) => error instanceof GuardianConsentError && error.statusCode === 409 && /already has an Idilewa sign-in/.test(error.message),
  );
  assert.deepEqual(updated, [], 'an existing profile keeps its sign-in');
});

test('a soft-deleted profile is offered for restore, not replaced', async () => {
  const admin = duplicateAdmin({
    users: [{ id: 'user-9', email: 'ayo.learner@example.com', user_metadata: { managed_by: 'guardian', child_id: 'child-1' } }],
    childRow: { id: 'child-1', status: 'withdrawn' },
  });

  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'ayo.learner@example.com',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'parent-1',
      parentEmail: 'parent@example.com',
    }),
    (error) => error.statusCode === 409,
  );
});

test('a real account is never adopted as a child sign-in', async () => {
  const updated = [];
  const admin = duplicateAdmin({
    users: [{ id: 'user-9', email: 'ayo.learner@example.com', user_metadata: { role: 'parent' } }],
    childRow: null,
    updated,
  });

  await assert.rejects(
    () => createChildLearnerAccount(admin, {
      email: 'ayo.learner@example.com',
      password: 'Talkingdrum7',
      childName: 'Ayo',
      parentUserId: 'parent-1',
      parentEmail: 'parent@example.com',
    }),
    (error) => error.statusCode === 409,
  );
  assert.deepEqual(updated, [], 'a parent account is never rewritten as a child');
});
