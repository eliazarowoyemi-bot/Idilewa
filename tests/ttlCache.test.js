import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cachedValue,
  invalidateCached,
  clearCachedValues,
  cachedValueCount,
} from '../src/server/ttlCache.js';

test('cachedValue serves the same result inside the TTL', async () => {
  clearCachedValues();
  let loads = 0;
  const load = async () => ({ value: ++loads });
  const first = await cachedValue('marketplace', 1_000, load);
  const second = await cachedValue('marketplace', 1_000, load);
  assert.equal(loads, 1);
  assert.equal(first, second);
});

test('cachedValue shares one in-flight load', async () => {
  clearCachedValues();
  let loads = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const load = async () => {
    loads += 1;
    await gate;
    return 'value';
  };
  const first = cachedValue('same-key', 1_000, load);
  const second = cachedValue('same-key', 1_000, load);
  release();
  assert.deepEqual(await Promise.all([first, second]), ['value', 'value']);
  assert.equal(loads, 1);
});

test('cachedValue reloads after the TTL', async () => {
  clearCachedValues();
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await cachedValue('short', 5, load), 1);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(await cachedValue('short', 5, load), 2);
});

test('a failed load is not cached', async () => {
  clearCachedValues();
  let loads = 0;
  const load = async () => {
    loads += 1;
    if (loads === 1) throw new Error('nope');
    return 'ok';
  };
  await assert.rejects(cachedValue('failure', 1_000, load), /nope/);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await cachedValue('failure', 1_000, load), 'ok');
  assert.equal(loads, 2);
});

test('invalidateCached removes one prefix and leaves the rest', async () => {
  clearCachedValues();
  await cachedValue('tutors:one', 1_000, async () => 1);
  await cachedValue('tutors:two', 1_000, async () => 2);
  await cachedValue('settings', 1_000, async () => 3);
  invalidateCached('tutors:');
  assert.equal(cachedValueCount(), 1);
  assert.equal(await cachedValue('settings', 1_000, async () => 4), 3);
});
