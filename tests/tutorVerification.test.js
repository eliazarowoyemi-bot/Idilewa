import assert from 'node:assert/strict';
import test from 'node:test';

import handler, {
  adminKeyConfigured,
  isReviewer,
  normalizeDocuments,
  validateApplication,
} from '../src/server/tutorVerification.js';
import { REQUIRED_DOCUMENTS } from '../src/server/verificationStore.js';

const tutorId = '11111111-2222-4333-8444-555555555555';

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

test('an application needs a country, a scope and at least one document', () => {
  assert.equal(validateApplication({}).ok, false);
  assert.deepEqual(Object.keys(validateApplication({}).errors).sort(), ['country', 'documents', 'scope']);

  const good = validateApplication({
    country: 'England',
    scope: 'both',
    documents: [{ id: 'identity', path: `documents/${tutorId}/identity-1.pdf` }],
  });
  assert.equal(good.ok, true);

  assert.equal(validateApplication({ country: 'England', scope: 'everyone', documents: [{}] }).ok, false);
});

test('only documents inside the tutor folder with a safe type are accepted', () => {
  const documents = normalizeDocuments(tutorId, [
    { id: 'identity', path: `documents/${tutorId}/identity-1.pdf`, fileName: 'passport.pdf' },
    { id: 'identity', path: `documents/${tutorId}/identity-2.jpg`, fileName: 'passport.jpg' },
    { id: 'references', path: 'documents/someone-else/references-1.pdf', fileName: 'refs.pdf' },
    { id: 'screening', path: `documents/${tutorId}/screening-1.exe`, fileName: 'bad.exe' },
    { id: 'unknown', path: `documents/${tutorId}/unknown-1.pdf` },
    { id: 'qualification', path: `documents/${tutorId}/../escape.pdf` },
  ]);
  assert.equal(documents.length, 1, 'one valid id survives, de-duplicated and sanitised');
  assert.equal(documents[0].id, 'identity');
  assert.equal(documents[0].path, `documents/${tutorId}/identity-2.jpg`);
});

test('the reviewer key is compared without leaking the value', () => {
  assert.equal(adminKeyConfigured({}), false);
  assert.equal(adminKeyConfigured({ VERIFICATION_ADMIN_KEY: 'secret-key' }), true);
  const env = { VERIFICATION_ADMIN_KEY: 'secret-key' };
  assert.equal(isReviewer({ headers: { 'x-verification-admin': 'secret-key' } }, env), true);
  assert.equal(isReviewer({ headers: { 'x-verification-admin': 'wrong-key' } }, env), false);
  assert.equal(isReviewer({ headers: {} }, env), false);
  assert.equal(isReviewer({ headers: { 'x-verification-admin': 'secret-key' } }, {}), false);
});

test('reviewer endpoints refuse to run without a configured key', async () => {
  const previous = process.env.VERIFICATION_ADMIN_KEY;
  delete process.env.VERIFICATION_ADMIN_KEY;
  try {
    const res = createResponse();
    await handler({ method: 'GET', headers: {}, url: '/api/verification/queue' }, res, 'queue');
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /not configured/i);
  } finally {
    if (previous === undefined) delete process.env.VERIFICATION_ADMIN_KEY;
    else process.env.VERIFICATION_ADMIN_KEY = previous;
  }
});

test('a wrong reviewer key is rejected before any data is read', async () => {
  const previous = process.env.VERIFICATION_ADMIN_KEY;
  process.env.VERIFICATION_ADMIN_KEY = 'reviewer-secret';
  try {
    const res = createResponse();
    await handler({ method: 'POST', headers: { 'x-verification-admin': 'nope' }, url: '/api/verification/review', body: {} }, res, 'review');
    assert.equal(res.statusCode, 401);
  } finally {
    if (previous === undefined) delete process.env.VERIFICATION_ADMIN_KEY;
    else process.env.VERIFICATION_ADMIN_KEY = previous;
  }
});

test('unknown verification actions return a 404', async () => {
  const res = createResponse();
  await handler({ method: 'GET', headers: {}, url: '/api/verification/nope' }, res, 'nope');
  assert.equal(res.statusCode, 404);
});

test('the config endpoint reports what the deployment can do', async () => {
  const res = createResponse();
  await handler({ method: 'GET', headers: {}, url: '/api/verification/config' }, res, 'config');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.fee.amountMinorUnits, 500);
  assert.equal(res.body.fee.currency, 'GBP');
  assert.equal(res.body.documents.length, REQUIRED_DOCUMENTS.length);
  assert.equal(typeof res.body.stripeConfigured, 'boolean');
  assert.equal(typeof res.body.reviewerConfigured, 'boolean');
});
