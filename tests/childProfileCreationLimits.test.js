import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

process.env.GUARDIAN_TOKEN_SECRET ||= 'test-only-secret-that-is-at-least-32-characters';

import {
  CHILD_PROFILE_HOURLY_IP_LIMIT,
  CHILD_PROFILE_HOURLY_LIMIT,
  enforceChildCreationRateLimit,
} from '../src/server/childRegistration.js';
import { BILLING_CATALOG, PAID_CHILD_PROFILE_LIMITS } from '../src/billingCatalog.js';

const root = path.join(import.meta.dirname, '..');
const registration = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');

/** Stands in for the guardian_rate_limit function: it counts each bucket and refuses past the limit. */
function limiterStub() {
  const buckets = new Map();
  const calls = [];
  return {
    calls,
    admin: {
      rpc: async (name, params) => {
        calls.push({ name, ...params });
        const count = (buckets.get(params.p_bucket_hash) || 0) + 1;
        buckets.set(params.p_bucket_hash, count);
        return { data: count <= params.p_limit, error: null };
      },
    },
  };
}

async function createMany(admin, count, address = '203.0.113.7') {
  for (let index = 0; index < count; index += 1) {
    await enforceChildCreationRateLimit(admin, { parentEmail: 'parent@example.com', clientAddress: address });
  }
}

test('a guardian on the largest plan can add every profile in one sitting', async () => {
  const { admin } = limiterStub();
  await createMany(admin, PAID_CHILD_PROFILE_LIMITS.maximum);
  assert.ok(CHILD_PROFILE_HOURLY_LIMIT >= PAID_CHILD_PROFILE_LIMITS.maximum);
});

test('the middle plan fills without hitting the hourly ceiling', async () => {
  const { admin } = limiterStub();
  await createMany(admin, BILLING_CATALOG.family.profileLimit);
});

test('the ceiling still closes on a guardian who keeps going', async () => {
  const { admin } = limiterStub();
  await createMany(admin, CHILD_PROFILE_HOURLY_LIMIT);
  await assert.rejects(
    () => enforceChildCreationRateLimit(admin, { parentEmail: 'parent@example.com', clientAddress: '203.0.113.7' }),
    /Too many attempts/,
  );
});

test('one address can add a whole plan of children', async () => {
  const { admin } = limiterStub();
  await createMany(admin, PAID_CHILD_PROFILE_LIMITS.maximum, '198.51.100.20');
  assert.ok(CHILD_PROFILE_HOURLY_IP_LIMIT >= PAID_CHILD_PROFILE_LIMITS.maximum);
});

test('child creation does not spend the tutor-connection request budget', async () => {
  const { admin, calls } = limiterStub();
  await enforceChildCreationRateLimit(admin, { parentEmail: 'parent@example.com', clientAddress: '203.0.113.7' });
  const actions = calls.map((call) => call.p_action);
  assert.deepEqual(actions, ['child-profile', 'child-profile_ip']);
  assert.ok(!actions.includes('request'), 'the consent request flow owns that bucket');
  assert.ok(!actions.includes('request_ip'));
});

test('the profile id comes back so the saved credentials stay linked to it', () => {
  assert.match(registration, /return sendApiJson\(res, 202, \{[\s\S]{0,400}?childId,/);
});

test('a taken child email points the guardian at the profile they can restore', () => {
  assert.match(registration, /restore that profile from your family dashboard/);
  assert.doesNotMatch(registration, /Use a different email address for your child\.'/);
});
