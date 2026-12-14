import assert from 'node:assert/strict';
import test from 'node:test';
import contactHandler from '../src/server/contactHandler.js';

process.env.SUPABASE_URL = 'https://project.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
process.env.GUARDIAN_TOKEN_SECRET = 'g'.repeat(64);

function createResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createRequest(body = {}) {
  return {
    method: 'POST',
    url: '/api/guardian/contact',
    headers: { 'x-vercel-forwarded-for': '203.0.113.7', 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Ada',
      email: 'ada@example.com',
      topic: 'support',
      message: 'I cannot open the story library on my phone.',
      ...body,
    }),
  };
}

function mockFetch({ rateLimit = () => jsonResponse(true), sendEmail = () => jsonResponse({ messageId: 'test' }, 201) } = {}) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.pathname === '/rest/v1/rpc/guardian_rate_limit') {
      return rateLimit(JSON.parse(init.body));
    }
    if (url.pathname === '/v3/smtp/email') return sendEmail(calls);
    throw new Error(`Unexpected request to ${url.pathname}`);
  };
  return {
    calls,
    restore() {
      globalThis.fetch = previousFetch;
    },
  };
}

test('contact form sends one email and applies the IP, email and global limits', async (t) => {
  const backend = mockFetch();
  t.after(() => backend.restore());

  const res = createResponse();
  await contactHandler(createRequest(), res);

  assert.equal(res.statusCode, 200);
  const limits = backend.calls
    .filter(({ url }) => url.pathname === '/rest/v1/rpc/guardian_rate_limit')
    .map(({ init }) => JSON.parse(init.body).p_action);
  assert.deepEqual(limits, ['contact_ip', 'contact_email', 'contact_global']);

  const sent = backend.calls.filter(({ url }) => url.pathname === '/v3/smtp/email');
  assert.equal(sent.length, 1);
  const payload = JSON.parse(sent[0].init.body);
  assert.equal(payload.replyTo.email, 'ada@example.com');
  assert.equal(payload.replyTo.name, 'Ada (website form)');
});

test('contact form still delivers when Brevo refuses the visitor reply-to', async (t) => {
  const backend = mockFetch({
    sendEmail: (calls) => (calls.filter(({ url }) => url.pathname === '/v3/smtp/email').length === 1
      ? jsonResponse({ message: 'Invalid reply-to' }, 400)
      : jsonResponse({ messageId: 'test' }, 201)),
  });
  t.after(() => backend.restore());

  const res = createResponse();
  await contactHandler(createRequest(), res);

  assert.equal(res.statusCode, 200);
  const sent = backend.calls.filter(({ url }) => url.pathname === '/v3/smtp/email');
  assert.equal(sent.length, 2);
  assert.equal(JSON.parse(sent[1].init.body).replyTo, undefined);
  assert.match(JSON.parse(sent[1].init.body).textContent, /ada@example\.com/);
});

test('contact form refuses the message when the rate-limit check fails', async (t) => {
  const backend = mockFetch({ rateLimit: () => jsonResponse({ message: 'down' }, 500) });
  t.after(() => backend.restore());

  const res = createResponse();
  await contactHandler(createRequest(), res);

  assert.equal(res.statusCode, 503);
  assert.equal(backend.calls.some(({ url }) => url.pathname === '/v3/smtp/email'), false);
});

test('contact form refuses the message when the rate-limit bucket is full', async (t) => {
  const backend = mockFetch({ rateLimit: () => jsonResponse(false) });
  t.after(() => backend.restore());

  const res = createResponse();
  await contactHandler(createRequest(), res);

  assert.equal(res.statusCode, 429);
  assert.equal(backend.calls.some(({ url }) => url.pathname === '/v3/smtp/email'), false);
});

test('contact form refuses the message when the rate-limit secret is missing', async (t) => {
  const backend = mockFetch();
  t.after(() => backend.restore());
  const secret = process.env.GUARDIAN_TOKEN_SECRET;
  delete process.env.GUARDIAN_TOKEN_SECRET;

  const res = createResponse();
  await contactHandler(createRequest(), res);

  process.env.GUARDIAN_TOKEN_SECRET = secret;
  assert.equal(res.statusCode, 503);
  assert.equal(backend.calls.some(({ url }) => url.pathname === '/v3/smtp/email'), false);
});
