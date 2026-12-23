import assert from 'node:assert/strict';
import test from 'node:test';

import learningCreditsHandler, { creditActionFor } from '../src/server/learningCreditsHandler.js';

function fakeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function deps({ childId = 'child-1', exhausted = false, spent = [] } = {}) {
  return {
    spent,
    resolveChild: async () => childId,
    readStatus: async () => ({
      limit: 1000,
      used: 340,
      remaining: 660,
      unlimited: false,
      resetsAt: '2026-12-17T23:00:00.000Z',
    }),
    spend: async (id, feature) => {
      spent.push({ id, feature });
      if (exhausted) {
        return {
          exhausted: true,
          cost: 15,
          feature,
          status: { limit: 1000, used: 1000, remaining: 0, resetsAt: '2026-12-17T23:00:00.000Z' },
        };
      }
      return {
        exhausted: false,
        cost: 10,
        feature,
        status: { limit: 1000, used: 350, remaining: 650, unlimited: false },
      };
    },
  };
}

async function call({ method = 'GET', action = '', body = null, options = {} } = {}) {
  const res = fakeRes();
  await learningCreditsHandler(
    { method, url: '/api/dashboard/credits', headers: {}, query: {}, body },
    res,
    action,
    deps(options),
  );
  return res;
}

test('the meter reads today\'s balance for a learner', async () => {
  const res = await call({ action: 'status' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.applies, true);
  assert.equal(res.body.remaining, 660);
  assert.equal(res.body.limit, 1000);
  assert.equal(res.body.resetsAt, '2026-12-17T23:00:00.000Z');
});

test('a guardian asking for a balance is told credits do not apply', async () => {
  const res = await call({ action: 'status', options: { childId: '' } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.applies, false);
});

test('spending a game round charges that learner', async () => {
  const spent = [];
  const res = await call({ method: 'POST', action: 'spend', body: { feature: 'games' }, options: { spent } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.exhausted, false);
  assert.equal(res.body.remaining, 650);
  assert.deepEqual(spent, [{ id: 'child-1', feature: 'games' }]);
});

test('the request that empties the day comes back as 402 with a reason', async () => {
  const res = await call({
    method: 'POST',
    action: 'spend',
    body: { feature: 'code' },
    options: { exhausted: true },
  });
  assert.equal(res.statusCode, 402);
  assert.equal(res.body.code, 'credits_exhausted');
  assert.equal(res.body.credits.remaining, 0);
  assert.match(res.body.error, /Coding/);
});

test('an unknown feature is refused before any credit is spent', async () => {
  const spent = [];
  const res = await call({ method: 'POST', action: 'spend', body: { feature: 'everything' }, options: { spent } });
  assert.equal(res.statusCode, 400);
  assert.equal(spent.length, 0);
});

test('a wrong method and an unknown route are answered plainly', async () => {
  assert.equal((await call({ method: 'POST', action: 'status' })).statusCode, 405);
  assert.equal((await call({ method: 'GET', action: 'spend' })).statusCode, 405);
  assert.equal((await call({ action: 'nonsense' })).statusCode, 404);
});

test('the action is found through the rewrite or through the public path', () => {
  assert.equal(creditActionFor({ url: '/api/dashboard/credits', query: {} }, 'status'), 'status');
  assert.equal(creditActionFor({ url: '/api/credits/spend' }, ''), 'spend');
  assert.equal(creditActionFor({ url: '/api/credits/status/' }, ''), 'status');
  assert.equal(creditActionFor({ url: '/api/dashboard/parent' }, ''), '');
});
