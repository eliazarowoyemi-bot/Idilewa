import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  CREDIT_COSTS,
  CREDIT_FEATURE_LABELS,
  DAILY_CREDIT_LIMIT,
  chargeAndRespond,
  creditDateKey,
  creditExhaustedBody,
  nextCreditResetAt,
  readLearningCredits,
  spendLearningCredits,
} from '../src/server/learningCredits.js';

const ZONE = 'Africa/Lagos';

/** A Supabase stand-in that answers the few queries the credits module makes. */
function fakeAdmin({ child = { parent_user_id: 'parent-1' }, subscriptions = [], used = 0, rpc = null } = {}) {
  const calls = { rpc: [] };
  const chain = (result) => {
    const api = {
      select: () => api,
      eq: () => api,
      in: () => api,
      ilike: () => api,
      maybeSingle: async () => result,
      single: async () => result,
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    };
    return api;
  };
  const tables = {
    children: chain({ data: child, error: null }),
    subscriptions: chain({ data: subscriptions, error: null }),
    child_daily_credits: chain({ data: used === null ? null : { credits_used: used }, error: null }),
  };
  return {
    calls,
    from(table) {
      if (!tables[table]) throw new Error(`Unexpected table ${table}`);
      return tables[table];
    },
    async rpc(name, params) {
      calls.rpc.push({ name, params });
      if (typeof rpc === 'function') return rpc(name, params);
      return rpc ?? { data: null, error: null };
    },
  };
}

test('the day turns over at midnight in the credit zone, not at UTC midnight', () => {
  // 23:30 UTC is already 00:30 the next day in Lagos (UTC+1).
  assert.equal(creditDateKey(new Date('2026-12-16T22:30:00Z'), ZONE), '2026-12-16');
  assert.equal(creditDateKey(new Date('2026-12-16T23:30:00Z'), ZONE), '2026-12-17');
  assert.equal(creditDateKey(new Date('2026-12-17T00:30:00Z'), ZONE), '2026-12-17');
});

test('the reset lands on the coming local midnight', () => {
  const reset = nextCreditResetAt(new Date('2026-12-16T22:30:00Z'), ZONE);
  assert.equal(reset.toISOString(), '2026-12-16T23:00:00.000Z');
  assert.equal(creditDateKey(reset, ZONE), '2026-12-17');
});

test('every listed feature has a cost and none is free', () => {
  for (const feature of ['voice', 'ai', 'code', 'games', 'development']) {
    assert.ok(Number.isFinite(CREDIT_COSTS[feature]), `${feature} must have a cost`);
    assert.ok(CREDIT_COSTS[feature] > 0, `${feature} must cost something`);
    assert.ok(CREDIT_FEATURE_LABELS[feature], `${feature} needs a name for the message`);
  }
  assert.equal(DAILY_CREDIT_LIMIT, 1000);
});

test('a free learner sees what is left of today', async () => {
  const admin = fakeAdmin({ used: 250 });
  const status = await readLearningCredits('child-1', { admin });
  assert.equal(status.limit, 1000);
  assert.equal(status.used, 250);
  assert.equal(status.remaining, 750);
  assert.equal(status.unlimited, false);
});

test('a learner with no usage yet gets the whole allowance', async () => {
  const admin = fakeAdmin({ used: null });
  const status = await readLearningCredits('child-1', { admin });
  assert.equal(status.remaining, 1000);
});

test('a paying family is unlimited and the counter is never touched', async () => {
  const admin = fakeAdmin({ subscriptions: [{ plan: 'family', status: 'active' }] });
  const status = await readLearningCredits('child-1', { admin });
  assert.equal(status.unlimited, true);
  assert.equal(status.remaining, null);

  const spent = await spendLearningCredits('child-1', 'code', { admin });
  assert.equal(spent.exhausted, false);
  assert.equal(spent.status.unlimited, true);
  assert.equal(admin.calls.rpc.length, 0, 'a paid family must not hit the counter');
});

test('a lapsed subscription is charged like a free plan', async () => {
  const admin = fakeAdmin({ subscriptions: [{ plan: 'family', status: 'canceled' }], used: 10 });
  const status = await readLearningCredits('child-1', { admin });
  assert.equal(status.unlimited, false);
  assert.equal(status.remaining, 990);
});

test('spending one action charges its cost and reports what is left', async () => {
  const admin = fakeAdmin({
    rpc: { data: [{ allowed: true, used: 20, remaining: 980 }], error: null },
  });
  const result = await spendLearningCredits('child-1', 'ai', { admin });
  assert.equal(result.exhausted, false);
  assert.equal(result.cost, CREDIT_COSTS.ai);
  assert.equal(result.status.remaining, 980);
  assert.equal(admin.calls.rpc[0].name, 'consume_learning_credits');
  assert.equal(admin.calls.rpc[0].params.p_cost, CREDIT_COSTS.ai);
  assert.equal(admin.calls.rpc[0].params.p_limit, 1000);
});

test('the action that crosses the line is refused, and the ones before it are not', async () => {
  let used = 990;
  const admin = fakeAdmin({
    rpc: (name, params) => {
      if (used + params.p_cost > params.p_limit) {
        return { data: [{ allowed: false, used, remaining: params.p_limit - used }], error: null };
      }
      used += params.p_cost;
      return { data: [{ allowed: true, used, remaining: params.p_limit - used }], error: null };
    },
  });

  const lastAllowed = await spendLearningCredits('child-1', 'voice', { admin });
  assert.equal(lastAllowed.exhausted, false);
  assert.equal(lastAllowed.status.remaining, 5);

  const refused = await spendLearningCredits('child-1', 'code', { admin });
  assert.equal(refused.exhausted, true);
  assert.equal(refused.status.remaining, 5);
  assert.equal(used, 995, 'a refused action must leave the counter alone');
});

test('a broken counter lets the lesson through instead of stopping it', async () => {
  const admin = fakeAdmin({ rpc: { data: null, error: { message: 'connection reset' } } });
  const result = await spendLearningCredits('child-1', 'voice', { admin });
  assert.equal(result.exhausted, false, 'a database failure must not lock a child out');
  assert.equal(result.status.remaining, 1000);
});

test('the exhausted message names the feature and both ways forward', () => {
  const body = creditExhaustedBody({
    feature: 'code',
    status: { limit: 1000, used: 1000, remaining: 0 },
  });
  assert.equal(body.code, 'credits_exhausted');
  assert.match(body.error, /Coding/);
  assert.match(body.error, /midnight/);
  assert.match(body.error, /monthly or yearly plan/);
  assert.equal(body.credits.remaining, 0);
});

test('a guardian or a signed-out visitor is never charged', async () => {
  const sent = [];
  const handled = await chargeAndRespond(
    { headers: {} },
    {},
    'ai',
    (res, status, body) => sent.push({ status, body }),
    { resolveChild: async () => '' },
  );
  assert.equal(handled, false);
  assert.equal(sent.length, 0);
});

test('a learner who is out of credits gets a 402 and the request stops', async () => {
  const sent = [];
  const handled = await chargeAndRespond(
    {},
    {},
    'ai',
    (res, status, body) => sent.push({ status, body }),
    {
      resolveChild: async () => 'child-1',
      spend: async () => ({
        exhausted: true,
        cost: 10,
        feature: 'ai',
        status: { limit: 1000, used: 1000, remaining: 0, resetsAt: '2026-12-17T23:00:00.000Z' },
      }),
    },
  );
  assert.equal(handled, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].status, 402);
  assert.equal(sent[0].body.code, 'credits_exhausted');
});

test('a learner with credits left is allowed through without a reply', async () => {
  const sent = [];
  const handled = await chargeAndRespond(
    {},
    {},
    'voice',
    (res, status, body) => sent.push({ status, body }),
    {
      resolveChild: async () => 'child-1',
      spend: async () => ({ exhausted: false, cost: 5, feature: 'voice', status: {} }),
    },
  );
  assert.equal(handled, false);
  assert.equal(sent.length, 0);
});

test('every feature endpoint charges before it does the work', async () => {
  const wiring = [
    ['api/ai/[...path].js', "'ai'"],
    ['api/code/run.js', "'code'"],
    ['api/translate.js', "'voice'"],
    ['api/plotweaver/[...path].js', "'voice'"],
  ];
  for (const [file, feature] of wiring) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(source, /chargeAndRespond/, `${file} must charge credits`);
    assert.ok(source.includes(`chargeAndRespond(req, res, ${feature}`), `${file} must charge ${feature}`);
  }
});

test('the game centre and the credit endpoint are wired on the client', async () => {
  const kids = await readFile(new URL('../kids.html', import.meta.url), 'utf8');
  assert.match(kids, /creditsExperience\.js/);
  assert.match(kids, /idilewaCredits/);
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /creditsExperience\.js/);
});

test('the meter opens the balance, never a paywall frozen at zero', async () => {
  const source = await readFile(new URL('../src/creditsExperience.js', import.meta.url), 'utf8');
  // The click handler used to close over the status from the first paint, so a
  // learner holding 1,000 credits was told they had used all 1,000.
  assert.match(source, /meter\.addEventListener\('click', openCreditsPanel\)/);
  assert.ok(!/addEventListener\('click', \(\) => openPaywall\(/.test(source),
    'the click must read the current balance, not a captured one');
  assert.match(source, /latestStatus = status;/);
  assert.match(source, /const finished = remaining <= 0;/);
  assert.match(source, /credits ready for today/);
  assert.match(source, /if \(!Number\.isFinite\(remaining\)\) return;/,
    'a missing balance must never render as zero credits');
});

test('a failed status refresh cannot wipe a balance that already arrived', async () => {
  const source = await readFile(new URL('../src/creditsExperience.js', import.meta.url), 'utf8');
  assert.match(source, /if \(!status\?\.applies && latestStatus\) return;/);
});

test('a page can host the meter in its own header', async () => {
  const source = await readFile(new URL('../src/creditsExperience.js', import.meta.url), 'utf8');
  assert.match(source, /\[data-credits-meter-host\]/);
  assert.match(source, /if \(meter\.parentElement !== host\) host\.append\(meter\)/);
  assert.match(source, /id-meter-inline/);
  assert.match(source, /!meter\.isConnected/,
    'a meter whose header was replaced must come home to the body');
  assert.match(source, /addEventListener\('hashchange'/);
  assert.match(source, /export function syncCreditsMeterPlacement\(\)/);
});

test('the meter clears the tab bar on mobile', async () => {
  const source = await readFile(new URL('../src/creditsExperience.js', import.meta.url), 'utf8');
  assert.match(source, /id-meter-above-tabs/);
  assert.match(source, /querySelector\('\.app-tabbar'\)/);
  assert.match(source, /--id-meter-lift/);
});
