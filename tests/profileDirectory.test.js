import assert from 'node:assert/strict';
import test from 'node:test';

import {
  avatarUrlFor,
  listRegisteredTutors,
  publicTutorCard,
  signProfileAvatars,
} from '../src/server/profileDirectory.js';

function createAdmin({ rows = [], signed = null, signingFails = false, signingThrows = false } = {}) {
  const calls = { filters: [], signing: [] };
  const query = {
    select(columns) { calls.select = columns; return query; },
    in(column, values) { calls.filters.push(['in', column, values]); return query; },
    eq(column, value) { calls.filters.push(['eq', column, value]); return query; },
    neq(column, value) { calls.filters.push(['neq', column, value]); return query; },
    order(column, options) { calls.filters.push(['order', column, options]); return query; },
    limit(value) { calls.filters.push(['limit', value]); return query; },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  const admin = {
    from(table) { calls.table = table; return query; },
    storage: {
      from(bucket) {
        return {
          async createSignedUrls(paths, ttl) {
            calls.signing.push({ bucket, paths, ttl });
            if (signingThrows) throw new Error('storage offline');
            if (signingFails) return { data: null, error: { message: 'denied' } };
            return {
              data: (signed || paths).map((path) => ({ path, signedUrl: `https://cdn.test/${path}?token=abc` })),
              error: null,
            };
          },
        };
      },
    },
  };
  return { admin, calls };
}

test('a signed tutor photo wins over the stored avatar column', async () => {
  const { admin } = createAdmin();
  const signed = await signProfileAvatars(admin, [{ profile_avatar_path: 'tutors/amina.jpg' }]);
  assert.equal(
    avatarUrlFor({ profile_avatar_path: 'tutors/amina.jpg', avatar_url: 'https://cdn.test/old.jpg' }, signed),
    'https://cdn.test/tutors/amina.jpg?token=abc',
  );
});

test('a learner or parent without a private path keeps their public avatar', async () => {
  const { admin, calls } = createAdmin();
  const signed = await signProfileAvatars(admin, [{ avatar_url: 'https://cdn.test/child.jpg' }]);
  assert.deepEqual(calls.signing, [], 'nothing to sign, so storage is never called');
  assert.equal(avatarUrlFor({ avatar_url: 'https://cdn.test/child.jpg' }, signed), 'https://cdn.test/child.jpg');
  assert.equal(avatarUrlFor(null, signed), null);
});

test('unreadable storage degrades to the fallback instead of failing the dashboard', async () => {
  const denied = createAdmin({ signingFails: true });
  assert.equal((await signProfileAvatars(denied.admin, [{ profile_avatar_path: 'a.jpg' }])).size, 0);

  const offline = createAdmin({ signingThrows: true });
  assert.equal((await signProfileAvatars(offline.admin, [{ profile_avatar_path: 'a.jpg' }])).size, 0);

  const restored = createAdmin();
  const signed = await signProfileAvatars(restored.admin, [{ profile_avatar_path: 'a.jpg' }]);
  assert.equal(signed.get('a.jpg'), 'https://cdn.test/a.jpg?token=abc');
});

test('the directory lists every registered tutor except the one who opted out', async () => {
  const { admin, calls } = createAdmin({
    rows: [{
      id: 'tutor-1',
      name: 'Adéọlá Bakare',
      bio: 'Patient Yorùbá tutor.',
      teaching_focus: 'Conversation',
      teaching_language: 'yoruba',
      profile_avatar_path: 'tutors/adeola.jpg',
      avatar_url: null,
      role: 'educator',
    }],
  });
  const tutors = await listRegisteredTutors(admin, { excludeId: 'learner-1' });

  assert.equal(calls.table, 'profiles');
  assert.deepEqual(calls.filters.find(([kind]) => kind === 'in'), ['in', 'role', ['educator', 'tutor']]);
  assert.deepEqual(calls.filters.find(([kind]) => kind === 'eq'), ['eq', 'tutor_directory_listed', true]);
  assert.deepEqual(calls.filters.find(([kind]) => kind === 'neq'), ['neq', 'id', 'learner-1']);
  assert.match(calls.select, /bio/);
  assert.match(calls.select, /profile_avatar_path/);
  assert.deepEqual(tutors, [{
    id: 'tutor-1',
    name: 'Adéọlá Bakare',
    bio: 'Patient Yorùbá tutor.',
    teachingFocus: 'Conversation',
    teachingLanguage: 'yoruba',
    avatarUrl: 'https://cdn.test/tutors/adeola.jpg?token=abc',
  }]);
});

test('a tutor card always has a name and a bio field, even when the row is sparse', () => {
  assert.deepEqual(publicTutorCard({ id: 'tutor-2' }), {
    id: 'tutor-2',
    name: 'Tutor',
    bio: '',
    teachingFocus: '',
    teachingLanguage: '',
    avatarUrl: null,
  });
});

test('a malformed directory response returns no tutors instead of throwing', async () => {
  const admin = {
    from() {
      return {
        select() { return this; },
        in() { return this; },
        eq() { return this; },
        order() { return this; },
        limit() { return this; },
        then(resolve) { return Promise.resolve({ data: { message: 'not a list' }, error: null }).then(resolve); },
      };
    },
  };
  assert.deepEqual(await listRegisteredTutors(admin, {}), []);
});
