import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { BILLING_CATALOG } from '../src/billingCatalog.js';
import {
  childProfileLimitMessage,
  countChildProfiles,
  planEntitlement,
  resolveParentEntitlement,
} from '../src/server/planEntitlements.js';

const registrationSource = await readFile(new URL('../src/server/childRegistration.js', import.meta.url), 'utf8');
const familyTaskSource = await readFile(new URL('../src/server/familyTasks.js', import.meta.url), 'utf8');
const migration = await readFile(
  new URL('../supabase/migrations/20261216000000_child_profile_limits_two_five.sql', import.meta.url),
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

test('the base plans allow two children and Family allows five', () => {
  assert.equal(BILLING_CATALOG.free.profileLimit, 2);
  assert.equal(BILLING_CATALOG.premium.profileLimit, 2);
  assert.equal(BILLING_CATALOG.family.profileLimit, 5);
  assert.equal(planEntitlement('free').profileLimit, 2);
  assert.equal(planEntitlement('premium').profileLimit, 2);
  assert.equal(planEntitlement('family').profileLimit, 5);
  assert.equal(planEntitlement('nonsense').profileLimit, 2);
});

test('only a paid, live Family subscription unlocks five and the family features', async () => {
  const paid = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'active' }] }), 'p1');
  assert.equal(paid.profileLimit, 5);
  assert.equal(paid.zoomLessons, true);
  assert.equal(paid.familyTasks, true);

  const trialing = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'trialing' }] }), 'p1');
  assert.equal(trialing.profileLimit, 5);
});

test('an unpaid, lapsed or cancelled Family row does not count', async () => {
  for (const status of ['past_due', 'canceled', 'incomplete', 'unpaid']) {
    const entitlement = await resolveParentEntitlement(
      fakeAdmin({ subscriptions: [{ plan: 'family', status }] }),
      'p1',
    );
    assert.equal(entitlement.profileLimit, 2, `${status} must not unlock five profiles`);
    assert.equal(entitlement.familyTasks, false, `${status} must not unlock family tasks`);
    assert.equal(entitlement.zoomLessons, false);
  }
});

test('a Premium subscriber keeps two children and no family features', async () => {
  const entitlement = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'premium', status: 'active' }] }), 'p1');
  assert.equal(entitlement.profileLimit, 2);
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
    'Your current plan includes 2 child profiles. Choose the Family plan to add up to 5.',
  );
  assert.match(childProfileLimitMessage(planEntitlement('family')), /already has 5 child profiles/);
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

test('the database function is brought in line with two and five', () => {
  assert.match(migration, /THEN 5 ELSE 2 END/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_parent_managed_child/);
});
