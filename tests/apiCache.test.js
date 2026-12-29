import test from 'node:test';
import assert from 'node:assert/strict';
import { sendApiJson } from '../src/server/authenticatedRequest.js';

function response() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('JSON responses are private by default', () => {
  const res = response();
  sendApiJson(res, 200, { ok: true });
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('public reads can opt into a CDN cache', () => {
  const res = response();
  sendApiJson(res, 200, { ok: true }, {
    cacheControl: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
  });
  assert.match(res.headers['Cache-Control'], /s-maxage=60/);
});
