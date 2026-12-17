import assert from 'node:assert/strict';
import test from 'node:test';

import { listRegisteredFamilies } from '../src/server/familyDirectory.js';

function createAdmin({ profiles = [], children = [], claims = [], profilesError = false } = {}) {
  const queries = [];

  function rowsFor(table, filters) {
    const find = (op, column) => filters.find((filter) => filter[0] === op && filter[1] === column);
    if (table === 'profiles') {
      if (profilesError) return null;
      const role = find('eq', 'role');
      if (role) return profiles.filter((row) => row.role === role[2]);
      const ids = find('in', 'id');
      if (ids) return profiles.filter((row) => ids[2].includes(row.id));
      return [];
    }
    if (table === 'children') {
      const parentIds = find('in', 'parent_user_id');
      return parentIds ? children.filter((row) => parentIds[2].includes(row.parent_user_id)) : [];
    }
    if (table === 'guardian_access_requests') {
      const emails = find('in', 'parent_email');
      return emails ? claims.filter((row) => emails[2].includes(row.parent_email)) : [];
    }
    return [];
  }

  const admin = {
    from(table) {
      const record = { table, filters: [] };
      const query = {
        select(columns) { record.columns = columns; return query; },
        in(column, values) { record.filters.push(['in', column, values]); return query; },
        eq(column, value) { record.filters.push(['eq', column, value]); return query; },
        order(column) { record.filters.push(['order', column]); return query; },
        limit(value) { record.limit = value; return query; },
        then(resolve, reject) {
          queries.push(record);
          const data = rowsFor(table, record.filters);
          if (data === null) return Promise.resolve({ data: null, error: { message: 'denied' } }).then(resolve, reject);
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    storage: {
      from(bucket) {
        return {
          async createSignedUrls(paths) {
            return {
              data: paths.map((path) => ({ path, signedUrl: `https://cdn.test/${bucket}/${path}?token=abc` })),
              error: null,
            };
          },
        };
      },
    },
  };
  return { admin, queries };
}

const guardian = {
  id: 'parent-1',
  name: 'Amaka Okafor',
  email: 'amaka@example.com',
  bio: 'Two children learning Yorùbá at home.',
  role: 'parent',
  profile_avatar_path: 'parents/amaka.jpg',
  avatar_url: null,
};

test('a tutor sees the guardian and the learners attached to that family', async () => {
  const { admin } = createAdmin({
    profiles: [
      guardian,
      { id: 'child-account-1', name: 'Tunde', bio: 'I like stories.', role: 'child', profile_avatar_path: 'learners/tunde.jpg', avatar_url: null },
    ],
    children: [{ id: 'managed-1', parent_user_id: 'parent-1', name: 'Tunde', age_group: '9_12', status: 'active' }],
    claims: [{ id: 'claim-1', parent_email: 'amaka@example.com', claimed_by: 'child-account-1', learner_alias: 'Tunde', status: 'used' }],
  });

  const families = await listRegisteredFamilies(admin);

  assert.equal(families.length, 1);
  const [family] = families;
  assert.equal(family.name, 'Amaka Okafor');
  assert.equal(family.bio, 'Two children learning Yorùbá at home.');
  assert.equal(family.avatarUrl, 'https://cdn.test/tutor-profile-media/parents/amaka.jpg?token=abc');
  assert.equal(family.learners.length, 1, 'the managed child and the claimed account are the same learner');
  assert.equal(family.learners[0].name, 'Tunde');
  assert.equal(family.learners[0].bio, 'I like stories.');
  assert.equal(family.learners[0].avatarUrl, 'https://cdn.test/tutor-profile-media/learners/tunde.jpg?token=abc');
});

test('a guardian email never leaves the server', async () => {
  const { admin } = createAdmin({
    profiles: [guardian],
    children: [{ id: 'managed-1', parent_user_id: 'parent-1', name: 'Tunde', age_group: '9_12', status: 'active' }],
    claims: [{ id: 'claim-1', parent_email: 'amaka@example.com', claimed_by: 'child-account-1', learner_alias: 'Tunde', status: 'used' }],
  });

  const families = await listRegisteredFamilies(admin);
  assert.equal(JSON.stringify(families).includes('@'), false);
});

test('a guardian who has not added a learner yet is still listed', async () => {
  const { admin } = createAdmin({ profiles: [guardian] });

  const families = await listRegisteredFamilies(admin);

  assert.equal(families.length, 1);
  assert.deepEqual(families[0].learners, []);
});

test('a learner claimed by another guardian is not attached to this family', async () => {
  const { admin } = createAdmin({
    profiles: [
      guardian,
      { id: 'child-account-9', name: 'Bisi', bio: '', role: 'child', profile_avatar_path: null, avatar_url: null },
    ],
    claims: [{ id: 'claim-9', parent_email: 'another@example.com', claimed_by: 'child-account-9', learner_alias: 'Bisi', status: 'used' }],
  });

  const families = await listRegisteredFamilies(admin);

  assert.deepEqual(families[0].learners, []);
});

test('an unreadable directory shows nothing instead of failing the dashboard', async () => {
  const { admin } = createAdmin({ profilesError: true });

  assert.deepEqual(await listRegisteredFamilies(admin), []);
});

test('one family shows at most six learners', async () => {
  const children = Array.from({ length: 9 }, (_, index) => ({
    id: `managed-${index}`,
    parent_user_id: 'parent-1',
    name: `Learner ${index}`,
    age_group: '9_12',
    status: 'active',
  }));
  const { admin } = createAdmin({ profiles: [guardian], children });

  const families = await listRegisteredFamilies(admin);

  assert.equal(families[0].learners.length, 6);
});
