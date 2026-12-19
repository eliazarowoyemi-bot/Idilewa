import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { BILLING_CATALOG, UNLIMITED_CHILD_PROFILES, getPlanQuote } from '../src/billingCatalog.js';
import {
  childProfileLimitMessage,
  countChildProfiles,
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

test('the free plan allows three children and a paid plan allows as many as a family has', () => {
  assert.equal(BILLING_CATALOG.free.profileLimit, 3);
  assert.equal(BILLING_CATALOG.premium.profileLimit, UNLIMITED_CHILD_PROFILES);
  assert.equal(BILLING_CATALOG.family.profileLimit, UNLIMITED_CHILD_PROFILES);
  assert.equal(planEntitlement('free').profileLimit, 3);
  assert.equal(planEntitlement('premium').profileLimit, Number.POSITIVE_INFINITY);
  assert.equal(planEntitlement('family').profileLimit, Number.POSITIVE_INFINITY);
  assert.equal(planEntitlement('nonsense').profileLimit, 3);
});

test('an unknown plan never unlocks the paid allowance', () => {
  assert.equal(planEntitlement(undefined).plan, 'free');
  assert.equal(planEntitlement('').profileLimit, 3);
});

test('a paid plan never refuses a child, however many are already on the account', () => {
  for (const owned of [0, 3, 4, 12, 40]) {
    assert.equal(owned >= planEntitlement('premium').profileLimit, false, `premium must accept child ${owned + 1}`);
    assert.equal(owned >= planEntitlement('family').profileLimit, false, `family must accept child ${owned + 1}`);
  }
});

test('a quote says "Unlimited" instead of leaking a number JSON cannot carry', () => {
  const paid = getPlanQuote('premium', 'monthly');
  assert.equal(paid.profileLimit, null);
  assert.equal(paid.profileLimitLabel, 'Unlimited');
  assert.equal(JSON.parse(JSON.stringify(paid)).profileLimitLabel, 'Unlimited');
});

test('only a paid, live Family subscription unlocks unlimited children and the family features', async () => {
  const paid = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'active' }] }), 'p1');
  assert.equal(paid.profileLimit, Number.POSITIVE_INFINITY);
  assert.equal(paid.zoomLessons, true);
  assert.equal(paid.familyTasks, true);

  const trialing = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'family', status: 'trialing' }] }), 'p1');
  assert.equal(trialing.profileLimit, Number.POSITIVE_INFINITY);
});

test('an unpaid, lapsed or cancelled Family row does not count', async () => {
  for (const status of ['past_due', 'canceled', 'incomplete', 'unpaid']) {
    const entitlement = await resolveParentEntitlement(
      fakeAdmin({ subscriptions: [{ plan: 'family', status }] }),
      'p1',
    );
    assert.equal(entitlement.profileLimit, 3, `${status} must not unlock the paid allowance`);
    assert.equal(entitlement.familyTasks, false, `${status} must not unlock family tasks`);
    assert.equal(entitlement.zoomLessons, false);
  }
});

test('a Premium subscriber gets unlimited children and no family features', async () => {
  const entitlement = await resolveParentEntitlement(fakeAdmin({ subscriptions: [{ plan: 'premium', status: 'active' }] }), 'p1');
  assert.equal(entitlement.profileLimit, Number.POSITIVE_INFINITY);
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
    'The Free plan includes 3 child profiles. Choose Premium or Family to add as many children as you like.',
  );
  assert.match(childProfileLimitMessage(planEntitlement('family')), /no limit on child profiles/);
  assert.match(childProfileLimitMessage(planEntitlement('premium')), /no limit on child profiles/);
  assert.equal(/Infinity|NaN|undefined/.test(
    [planEntitlement('free'), planEntitlement('premium'), planEntitlement('family')]
      .map(childProfileLimitMessage).join(' '),
  ), false);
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

test('a paid parent never meets a ceiling and a free parent stops at the fourth child', async () => {
  const canAdd = async (plan, childCount) => {
    const admin = fakeAdmin({
      subscriptions: plan === 'free' ? [] : [{ plan, status: 'active' }],
      childCount,
    });
    const entitlement = await resolveParentEntitlement(admin, 'p1');
    const owned = await countChildProfiles(admin, 'p1', 'parent@example.com');
    return owned < entitlement.profileLimit;
  };

  for (const plan of ['premium', 'family']) {
    assert.equal(await canAdd(plan, 0), true);
    assert.equal(await canAdd(plan, 4), true, `${plan} must let the fifth child in`);
    assert.equal(await canAdd(plan, 10), true, `${plan} must let the eleventh child in`);
    assert.equal(await canAdd(plan, 40), true, `${plan} must keep letting children in`);
  }

  assert.equal(await canAdd('free', 0), true);
  assert.equal(await canAdd('free', 2), true, 'the third child must go in on the free plan');
  assert.equal(await canAdd('free', 3), false, 'the fourth child must be refused on the free plan');
});
