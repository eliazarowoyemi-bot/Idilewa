import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../src/server/educatorZoomMeeting.js';

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('instant Zoom meeting endpoint requires an authenticated tutor', async () => {
  const response = createResponse();
  await handler({ method: 'POST', headers: {} }, response);

  assert.equal(response.statusCode, 401);
  assert.match(response.body.error, /sign in/i);
  assert.equal(response.headers['Cache-Control'], 'no-store');
});

test('instant Zoom meeting endpoint only accepts POST requests', async () => {
  const response = createResponse();
  await handler({ method: 'GET', headers: {} }, response);

  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'POST');
});
