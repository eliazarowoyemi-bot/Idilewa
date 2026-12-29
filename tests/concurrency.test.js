import test from 'node:test';
import assert from 'node:assert/strict';
import { mapWithConcurrency } from '../src/server/concurrency.js';

test('mapWithConcurrency preserves order and caps active work', async () => {
  let active = 0;
  let peak = 0;
  const results = await mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (value) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return value * 2;
  });
  assert.deepEqual(results, [2, 4, 6, 8, 10, 12]);
  assert.equal(peak, 2);
});

test('mapWithConcurrency returns an empty list unchanged', async () => {
  assert.deepEqual(await mapWithConcurrency([], 4, async (value) => value), []);
});

test('mapWithConcurrency handles a limit larger than the list', async () => {
  const results = await mapWithConcurrency(['a', 'b'], 10, async (value) => value.toUpperCase());
  assert.deepEqual(results, ['A', 'B']);
});
