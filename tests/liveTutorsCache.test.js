import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readTutorCache,
  writeTutorCache,
  TUTOR_CACHE_KEY,
  TUTOR_CACHE_MS,
} from '../src/liveTutors.js';

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test('a fresh tutor payload is read from session storage', () => {
  const storage = createStorage();
  const payload = { verified: [{ id: 'a' }], tutors: [] };
  writeTutorCache(payload, storage, 1_000);
  assert.deepEqual(readTutorCache(storage, 1_000 + TUTOR_CACHE_MS), payload);
});

test('an expired tutor payload is ignored', () => {
  const storage = createStorage();
  writeTutorCache({ verified: [], tutors: [] }, storage, 1_000);
  assert.equal(readTutorCache(storage, 1_000 + TUTOR_CACHE_MS + 1), null);
});

test('corrupt storage falls back to a live fetch', () => {
  const storage = createStorage();
  storage.setItem(TUTOR_CACHE_KEY, '{not json');
  assert.equal(readTutorCache(storage, 1_000), null);
});

test('storage failures never break the tutor rail', () => {
  const storage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
  };
  assert.equal(readTutorCache(storage, 1_000), null);
  assert.doesNotThrow(() => writeTutorCache({ verified: [], tutors: [] }, storage, 1_000));
});
