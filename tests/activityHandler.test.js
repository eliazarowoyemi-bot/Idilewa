import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import activityHandler from '../src/server/activityHandler.js';

function createResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('the activity endpoint only accepts POST', async () => {
  const response = createResponse();
  await activityHandler({ method: 'GET', headers: {} }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'POST');
});

test('the activity endpoint is mounted on the existing dashboard function', async () => {
  const router = await readFile(new URL('../api/dashboard/[...path].js', import.meta.url), 'utf8');
  assert.match(router, /activityHandler/);
  assert.match(router, /activity: activityHandler/);
});
