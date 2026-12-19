import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { BILLING_CATALOG, PAID_CHILD_PROFILE_LIMITS } from '../src/billingCatalog.js';
import {
  childProfileLimitMessage,
  countChildProfiles,
  paidProfileLimit,
  planEntitlement,
  resolveParentEntitlement,
} from '../src/server/planEntitlements.js';

const registrationSource = await readFile(new URL('../src/server/childRegistration.js', import.meta.url), 'utf8');
const familyTaskSource = await readFile(new URL('../src/server/familyTasks.js', import.meta.url), 'utf8');
const migration = await readFile(
  new URL('../supabase/migrations/20261216010000_child_profile_limits_five_ten.sql', import.meta.url),
  'utf8',
);

// Minimal stand-in for the Supabase client: the entitlement code only needs
// .from(table).select(...).eq(...).ilike(...) to resolve to a fixed result.
function fakeAdmin({ subscriptions = [], childCount = 0, claims = [], failOn } = {}) {
  return {
    from(table) {
      const query = {
        select: () => query,
        eq: () => query,
        ilike: () => query,
        in: () => query,
        then: (resolve) => resolve(
          failOn === table
            ? { error: new Error(`${table} unavailable`) }
            : {
              data: table === 'subscriptions' ? subscriptions : table === 'guardian_access_requests' ? claims : null,
              count: table === 'children' ? childCount : null,
              error: null,
            },
        ),
      };
      return query;
    },
  };
}

test('the free plans allow two children and a paid plan allows five to ten', () => {
  assert.equal(BILLING_CATALOG.free.profileLimit, 2);
  assert.equal(BILLING_CATALOG.premium.profileLimit, PAID_CHILD_PROFILE_LIMITS.minimum);
  assert.equal(BILLING_CATALOG.family.profileLimit, PAID_CHILD_PROFILE_LIMITS.maximum);
  assert.equal(planEntitlement('free').profileLimit, 2);
  assert.equal(planEntitlement('premium').profileLimit, 5);
  assert.equal(planEntitlement('family').profileLimit, 10);
  assert.equal(planEntitlement('nonsense').profileLimit, 2);
});

test('a paid allowance is clamped between five and ten children', () => {
  assert.equal(paidProfileLimit(0), 5);
  assert.equal(paidProfileLimit(3), 5);
  assert.equal(paidProfileLimit(7), 7);
  assert.equal(paidProfileLimit(11), 10);
  assert.equal(paidProfileLimit(Number.NaN), 10);
  assert.equal(paidProfileLimit(undefined), 10);
});

test('only a paid, live Family subscription unlocks ten children and the family features', async () => {
  const paid = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'active' }] }), 'p1');
  assert.equal(paid.profileLimit, 10);
  assert.equal(paid.zoomLessons, true);
  assert.equal(paid.familyTasks, true);

  const trialing = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'trialing' }] }), 'p1');
  assert.equal(trialing.profileLimit, 10);
});

test('an unpaid, lapsed or cancelled Family row does not count', async () => {
  for (const status of ['past_due', 'canceled', 'incomplete', 'unpaid']) {
    const entitlement = await resolveParentEntitlement(
      fakeAdmin({ subscriptions: [{ plan: 'family', status }] }),
      'p1',
    );
    assert.equal(entitlement.profileLimit, 2, `${status} must not unlock the paid allowance`);
    assert.equal(entitlement.familyTasks, false, `${status} must not unlock family tasks`);
    assert.equal(entitlement.zoomLessons, false);
  }
});

test('a Premium subscriber gets the paid floor of five children and no family features', async () => {
  const entitlement = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'premium', status: 'active' }] }), 'p1');
  assert.equal(entitlement.profileLimit, 5);
  assert.equal(entitlement.familyTasks, false);
});

test('children claimed through a guardian request count towards the limit', async () => {
  const admin = fakeAdmin({ childCount: 1, claims: [{ claimed_by: 'c1' }, { claimed_by: 'c1' }, { claimed_by: 'c2' }] });
  assert.equal(await countChildProfiles(admin, 'p1', 'parent@example.com'), 3);
  assert.equal(await countChildProfiles(admin, 'p1', ''), 1);
});

test('a database failure is surfaced instead of silently allowing a child', async () => {
  await assert.rejects(() => resolveParentEntitlement(fakeAdmin({ failOn: 'subscriptions' }), 'p1'));
  await assert.rejects(() => countChildProfiles(fakeAdmin({ failOn: 'children' }), 'p1', 'parent@example.com'));
});

test('the limit message names the allowance the parent actually has', () => {
  assert.equal(
    childProfileLimitMessage(planEntitlement('free')),
    'Your current plan includes 2 child profiles. Choose the Family plan to add up to 10.',
  );
  assert.match(childProfileLimitMessage(planEntitlement('family')), /already has 10 child profiles/);
  assert.match(childProfileLimitMessage(planEntitlement('premium')), /includes 5 child profiles/);
});

test('registration applies the allowance instead of the retired database limit', () => {
  assert.match(registrationSource, /resolveParentEntitlement\(admin, profile\.id\)/);
  assert.match(registrationSource, /countChildProfiles\(admin, profile\.id, input\.parentEmail\)/);
  assert.match(registrationSource, /alreadyOwned >= entitlement\.profileLimit/);
  assert.equal(registrationSource.includes('create_parent_managed_child'), false,
    'the stale one-child function must not gate new profiles');
  assert.equal(/one child profile|four child profiles/.test(registrationSource), false);
});

test('family tasks need the Family plan, for a child as well as a parent', () => {
  assert.match(familyTaskSource, /async function assertFamilyTasksAllowed/);
  assert.equal((familyTaskSource.match(/await assertFamilyTasksAllowed\(admin, /g) || []).length, 2);
});

test('the database function is brought in line with five and ten', () => {
  assert.match(migration, /plan = 'family'[\s\S]*?THEN 10/);
  assert.match(migration, /plan = 'premium'[\s\S]*?THEN 5/);
  assert.match(migration, /ELSE 2/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_parent_managed_child/);
});

test('a paid parent can add the fifth child and stops at the eleventh', async () => {
  const canAdd = async (plan, childCount) => {
    const admin = fakeAdmin({
      subscriptions: plan === 'free' ? [] : [{ plan, status: 'active' }],
      childCount,
    });
    const entitlement = await resolveParentEntitlement(admin, 'p1');
    const owned = await countChildProfiles(admin, 'p1', 'parent@example.com');
    return owned < entitlement.profileLimit;
  };

  assert.equal(await canAdd('family', 0), true);
  assert.equal(await canAdd('family', 4), true, 'the fifth child must go in');
  assert.equal(await canAdd('family', 9), true, 'the tenth child must go in');
  assert.equal(await canAdd('family', 10), false, 'the eleventh child must be refused');
  assert.equal(await canAdd('premium', 4), true);
  assert.equal(await canAdd('premium', 5), false);
  assert.equal(await canAdd('free', 2), false);
});
