import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

process.env.GUARDIAN_TOKEN_SECRET ||= 'test-only-secret-that-is-at-least-32-characters';

import {
  CHILD_PROFILE_HOURLY_IP_LIMIT,
  CHILD_PROFILE_HOURLY_LIMIT,
  enforceChildCreationRateLimit,
} from '../src/server/childRegistration.js';
import { enforceGuardianRateLimit } from '../src/server/guardianConsent.js';
import { planEntitlement } from '../src/server/planEntitlements.js';

const root = path.join(import.meta.dirname, '..');
const registration = readFileSync(path.join(root, 'src/server/childRegistration.js'), 'utf8');

/** The action names the guardian_rate_limit function was created with. */
function sqlRateLimitActions() {
  const dir = path.join(root, 'supabase/migrations');
  let actions = null;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(path.join(dir, file), 'utf8');
    const block = sql.match(/p_action NOT IN \(([\s\S]*?)\)\s*OR/i);
    if (block) actions = new Set([...block[1].matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1]));
  }
  return actions;
}

const SQL_ACTIONS = sqlRateLimitActions();

/**
 * Mirrors the two database counters, including the trap that made this
 * necessary: guardian_rate_limit answers FALSE for an action name it was not
 * created with, which the server reads as "over the limit".
 */
function limiterStub() {
  const buckets = new Map();
  const calls = [];
  const bump = (hash, limit) => {
    const count = (buckets.get(hash) || 0) + 1;
    buckets.set(hash, count);
    return count <= limit;
  };
  return {
    calls,
    admin: {
      rpc: async (name, params) => {
        calls.push({ name, ...params });
        if (name === 'guardian_rate_limit') {
          if (!SQL_ACTIONS.has(params.p_action)) return { data: false, error: null };
          return { data: bump(params.p_bucket_hash, params.p_limit), error: null };
        }
        if (name === 'consume_ai_conversation_rate_limit') {
          return { data: bump(params.p_bucket_hash, params.p_max_requests), error: null };
        }
        return { data: null, error: null };
      },
    },
  };
}

const address = '203.0.113.7';
const addChild = (admin) => enforceChildCreationRateLimit(admin, { parentEmail: 'parent@example.com', clientAddress: address });

async function createMany(admin, count) {
  for (let index = 0; index < count; index += 1) await addChild(admin);
}

test('the first child a guardian adds is never refused', async () => {
  const { admin } = limiterStub();
  await addChild(admin);
});

test('child creation never asks the function that only knows fixed action names', async () => {
  const { admin, calls } = limiterStub();
  await addChild(admin);
  assert.ok(calls.length > 0);
  assert.deepEqual(
    calls.filter((call) => call.name === 'guardian_rate_limit'),
    [],
    'guardian_rate_limit refuses unknown actions, so it must not be used for child creation',
  );
});

test('the code only names actions the database function actually has', () => {
  assert.ok(SQL_ACTIONS, 'no migration defines the rate limit whitelist');
  const source = readFileSync(path.join(root, 'src/server/guardianConsent.js'), 'utf8');
  const block = source.match(/const NATIVE_RATE_LIMIT_ACTIONS = new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(block, 'NATIVE_RATE_LIMIT_ACTIONS is missing');
  const named = [...block[1].matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1]);
  const missing = named.filter((action) => !SQL_ACTIONS.has(action));
  assert.deepEqual(missing, [], `these actions would be refused by the database: ${missing.join(', ')}`);
});

test('an action the database does not know still gets a working limit', async () => {
  const { admin, calls } = limiterStub();
  await enforceGuardianRateLimit(admin, 'parent@example.com', 'child-code', 2, 900);
  await enforceGuardianRateLimit(admin, 'parent@example.com', 'child-code', 2, 900);
  assert.equal(calls.every((call) => call.name === 'consume_ai_conversation_rate_limit'), true);
  await assert.rejects(
    () => enforceGuardianRateLimit(admin, 'parent@example.com', 'child-code', 2, 900),
    /Too many attempts/,
  );
});

test('an action the database does know still uses the database function', async () => {
  const { admin, calls } = limiterStub();
  await enforceGuardianRateLimit(admin, 'parent@example.com', 'request', 2, 3_600);
  assert.equal(calls[0].name, 'guardian_rate_limit');
});

test('a counter that cannot be reached lets the guardian through', async () => {
  const admin = { rpc: async () => ({ data: null, error: { message: 'connection reset' } }) };
  await enforceGuardianRateLimit(admin, 'parent@example.com', 'child-profile', 1, 3_600);
});

test('a paying family can add more children than the old ten-child ceiling', async () => {
  const { admin } = limiterStub();
  await createMany(admin, 12);
});

test('the hourly guard sits far above any real family', () => {
  assert.ok(CHILD_PROFILE_HOURLY_LIMIT >= 20, 'a large family must never meet the guard');
  assert.ok(CHILD_PROFILE_HOURLY_IP_LIMIT > CHILD_PROFILE_HOURLY_LIMIT);
});

test('a paid plan is never the reason a child is refused', () => {
  for (const plan of ['premium', 'family']) {
    const limit = planEntitlement(plan).profileLimit;
    for (const owned of [0, 3, 10, 25]) {
      assert.equal(owned >= limit, false, `${plan} must accept another child with ${owned} already on the account`);
    }
  }
});

test('a free plan stops at the fourth child and says how to go further', () => {
  const limit = planEntitlement('free').profileLimit;
  assert.equal(limit, 3);
  for (const owned of [0, 1, 2]) assert.equal(owned >= limit, false, `child ${owned + 1} must be allowed`);
  assert.equal(3 >= limit, true, 'the fourth child must be refused');
});

test('the ceiling still closes on a guardian who keeps going', async () => {
  const { admin } = limiterStub();
  await createMany(admin, CHILD_PROFILE_HOURLY_LIMIT);
  await assert.rejects(() => addChild(admin), /Too many attempts/);
});

test('one address can add a whole plan of children', async () => {
  const { admin } = limiterStub();
  await createMany(admin, 12);
  assert.ok(CHILD_PROFILE_HOURLY_IP_LIMIT >= 12);
});

test('the profile id comes back so the saved credentials stay linked to it', () => {
  assert.match(registration, /return sendApiJson\(res, 202, \{[\s\S]{0,400}?childId,/);
});

test('a taken child email points the guardian at the profile they can restore', () => {
  assert.match(registration, /restore that profile from your family dashboard/);
  assert.doesNotMatch(registration, /Use a different email address for your child\.'/);
});
