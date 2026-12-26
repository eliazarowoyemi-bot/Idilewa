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
  new URL('../supabase/migrations/20261216020000_unlimited_child_profiles.sql', import.meta.url),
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

test('no plan limits how many children a parent manages', () => {
  for (const plan of ['free', 'premium', 'family']) {
    assert.equal(BILLING_CATALOG[plan].profileLimit, UNLIMITED_CHILD_PROFILES, `${plan} must have no profile cap`);
    assert.equal(planEntitlement(plan).profileLimit, Number.POSITIVE_INFINITY);
  }
  assert.equal(planEntitlement('nonsense').profileLimit, Number.POSITIVE_INFINITY);
  assert.equal(planEntitlement('').profileLimit, Number.POSITIVE_INFINITY);
});

test('an unknown plan still falls back to the free plan', () => {
  assert.equal(planEntitlement(undefined).plan, 'free');
  assert.equal(planEntitlement('nonsense').plan, 'free');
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
    assert.equal(entitlement.profileLimit, Number.POSITIVE_INFINITY, 'profiles are never capped by plan');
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

test('the refusal message never quotes a plan allowance that no longer exists', () => {
  for (const plan of ['free', 'premium', 'family']) {
    const message = childProfileLimitMessage(planEntitlement(plan));
    assert.equal(/Free plan includes|Upgrade|Premium or Family/.test(message), false, `${plan} must not sell an upgrade`);
    assert.equal(/Infinity|NaN|undefined|\d+ child profiles/.test(message), false, `${plan} must not quote a number`);
  }
});

test('registration applies the allowance instead of the retired database limit', () => {
  assert.match(registrationSource, /resolveParentEntitlement\(admin, profile\.id\)/);
  assert.match(registrationSource, /countChildProfiles\(admin, profile\.id, input\.parentEmail\)/);
  assert.match(registrationSource, /alreadyOwned >= entitlement\.profileLimit/);
  assert.equal(registrationSource.includes('create_parent_managed_child'), false,
    'the stale one-child function must not gate new profiles');
  assert.equal(/one child profile|four child profiles/.test(registrationSource), false);
});

test('family tasks are free for every family, with no plan read on the path', () => {
  assert.doesNotMatch(familyTaskSource, /assertFamilyTasksAllowed/, 'the plan gate is gone');
  assert.doesNotMatch(familyTaskSource, /resolveParentEntitlement/, 'tasks never consult a subscription');
  assert.match(familyTaskSource, /loadGuardianLearners/, 'a parent sees the children they added');
  assert.match(familyTaskSource, /loadTutorLearners/, 'and a tutor sees the children their family approved');
});

test('the database function no longer counts children before it inserts', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_parent_managed_child/);
  assert.doesNotMatch(migration, /CHILD_PROFILE_LIMIT_REACHED/, 'the cap must be gone from the database too');
  assert.doesNotMatch(migration, /v_profile_limit|v_profile_count/);
  assert.match(migration, /INSERT INTO public\.children/);
});

test('no parent meets a ceiling, whatever they pay', async () => {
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
  assert.equal(await canAdd('free', 3), true, 'the fourth child must go in on the free plan');
  assert.equal(await canAdd('free', 40), true, 'a large family must keep going on the free plan');
});
