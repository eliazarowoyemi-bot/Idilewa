import assert from 'node:assert/strict';
import test from 'node:test';

import {
  REQUIRED_DOCUMENTS,
  emptyRecord,
  isBadged,
  isVerified,
  listRecords,
  mergeDocuments,
  missingDocuments,
  normalizeRecord,
  ownVerification,
  publicVerification,
  readRecord,
  teachingPermission,
  verificationStatusMap,
  writeRecord,
} from '../src/server/verificationStore.js';

function allDocuments(tutorId = 'tutor-1') {
  return REQUIRED_DOCUMENTS.map((document) => ({
    id: document.id,
    path: `documents/${tutorId}/${document.id}-1.pdf`,
    fileName: `${document.id}.pdf`,
    uploadedAt: '2026-01-01T00:00:00.000Z',
  }));
}

function approvedRecord(overrides = {}) {
  return normalizeRecord('tutor-1', {
    ...emptyRecord('tutor-1'),
    status: 'approved',
    country: 'England',
    scope: 'both',
    documents: allDocuments(),
    fee: { paidAt: '2026-01-02T00:00:00.000Z', amountMinorUnits: 500, currency: 'GBP', reference: 'cs_live_1' },
    checks: Object.fromEntries(REQUIRED_DOCUMENTS.map((document) => [document.id, { status: 'approved', at: '2026-01-03T00:00:00.000Z' }])),
    adultApproved: true,
    childApproved: true,
    reviewedAt: '2026-01-03T00:00:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
    ...overrides,
  });
}

function createAdmin(store = new Map()) {
  return {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'tutor-verification');
        return {
          async download(path) {
            if (!store.has(path)) return { data: null, error: { message: 'Object not found' } };
            return { data: { text: async () => store.get(path) }, error: null };
          },
          async upload(path, blob) {
            store.set(path, await blob.text());
            return { data: { path }, error: null };
          },
          async list() {
            return {
              data: [...store.keys()].filter((name) => name.endsWith('.json')).map((name) => ({ name })),
              error: null,
            };
          },
        };
      },
    },
  };
}

test('verified means the documents are in, and the fee does not change that', () => {
  assert.equal(isVerified(approvedRecord()), true);
  assert.equal(isVerified(approvedRecord({ fee: { paidAt: null } })), true, 'an unpaid tutor is still verified');

  assert.equal(isVerified(approvedRecord({ documents: allDocuments().slice(0, 3) })), false, 'missing documents block verification');
  assert.equal(isVerified(approvedRecord({ expiresAt: '2020-01-01T00:00:00.000Z' })), false, 'an expired review is not verified');
  assert.equal(isVerified(null), false);
});

test('submitting every document is enough: a reviewer is not the gate', () => {
  for (const status of ['submitted', 'in_review', 'approved']) {
    assert.equal(isVerified(approvedRecord({ status })), true, `${status} with every document must be verified`);
    assert.equal(isBadged(approvedRecord({ status })), true, `${status} plus the fee must be badged`);
  }
  for (const status of ['draft', 'changes_requested', 'rejected', 'suspended']) {
    assert.equal(isVerified(approvedRecord({ status })), false, `${status} must not be verified`);
    assert.equal(isBadged(approvedRecord({ status })), false, `${status} must not be badged`);
  }
});

test('a tutor who has not submitted the application stays unverified however many files are uploaded', () => {
  assert.equal(isVerified(approvedRecord({ status: 'draft' })), false);
  assert.equal(isVerified(approvedRecord({ status: 'draft', fee: { paidAt: '2026-01-02T00:00:00.000Z' } })), false,
    'paying the fee cannot buy a badge before submitting');
});

test('badged means verified and the £5 fee is paid', () => {
  assert.equal(isBadged(approvedRecord()), true);
  assert.equal(isBadged(approvedRecord({ fee: { paidAt: null } })), false, 'the badge needs the fee');
  assert.equal(isBadged(approvedRecord({ documents: allDocuments().slice(0, 3) })), false, 'the badge needs every document');
  assert.equal(isBadged(approvedRecord({ status: 'submitted' })), true, 'submitting everything plus the fee is enough');
  assert.equal(isBadged(null), false);
});

test('teaching permission follows the reviewed audience', () => {
  assert.equal(teachingPermission(approvedRecord(), 'child'), true);
  assert.equal(teachingPermission(approvedRecord(), 'adult'), true);
  assert.equal(teachingPermission(approvedRecord({ childApproved: false }), 'child'), false);
  assert.equal(teachingPermission(approvedRecord({ childApproved: false }), 'adult'), true);
  assert.equal(teachingPermission(approvedRecord({ fee: { paidAt: null } }), 'adult'), false);
  assert.equal(teachingPermission(approvedRecord(), 'everyone'), false);
});

test('missing documents lists what the reviewer still needs', () => {
  assert.deepEqual(missingDocuments(emptyRecord('tutor-1')), REQUIRED_DOCUMENTS.map((document) => document.id));
  const partial = approvedRecord({ documents: allDocuments().slice(0, 1) });
  assert.equal(missingDocuments(partial).length, REQUIRED_DOCUMENTS.length - 1);
  assert.deepEqual(missingDocuments(approvedRecord()), []);
});

test('the public payload never leaks document paths or reviewer notes', () => {
  const payload = publicVerification(approvedRecord());
  const serialized = JSON.stringify(payload);
  assert.equal(payload.verified, true);
  assert.equal(payload.badged, true);
  assert.equal(payload.badge, 'Blue tick');
  assert.equal(payload.statusLabel, 'Documents approved and fee paid');
  assert.equal(serialized.includes('documents/'), false);
  assert.equal(serialized.includes('cs_live_1'), false);
  assert.equal(Object.keys(payload).sort().join(','), 'badge,badged,permission,reviewedAt,statusLabel,verified');
  assert.equal(publicVerification(approvedRecord({ status: 'draft' })).badge, '', 'a draft carries no badge');
});

test('an unpaid but verified tutor has approved documents and carries no badge', () => {
  const payload = publicVerification(approvedRecord({ fee: { paidAt: null } }));
  assert.equal(payload.verified, true);
  assert.equal(payload.badged, false);
  assert.equal(payload.badge, '', 'the badge is reserved for tutors who paid');
  assert.equal(payload.statusLabel, 'Documents approved');
  assert.deepEqual(payload.permission, { child: false, adult: false }, 'teaching still needs the fee');
});

test('the tutor view reports progress without exposing stored paths', () => {
  const own = ownVerification(approvedRecord({ documents: allDocuments().slice(0, 2) }));
  assert.equal(own.documents.filter((document) => document.uploaded).length, 2);
  assert.equal(own.missingDocuments.length, REQUIRED_DOCUMENTS.length - 2);
  assert.equal(JSON.stringify(own).includes('documents/tutor-1'), false);
  assert.equal(own.fee.paid, true);
});

test('new uploads replace the same document and keep the rest', () => {
  const merged = mergeDocuments(
    [{ id: 'identity', path: 'documents/t/identity-1.pdf' }, { id: 'references', path: 'documents/t/references-1.pdf' }],
    [{ id: 'identity', path: 'documents/t/identity-2.pdf' }],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((item) => item.id === 'identity').path, 'documents/t/identity-2.pdf');
});

test('records round-trip through the private bucket', async () => {
  const store = new Map();
  const admin = createAdmin(store);
  assert.equal(await readRecord(admin, 'tutor-1'), null);

  await writeRecord(admin, 'tutor-1', approvedRecord());
  const read = await readRecord(admin, 'tutor-1');
  assert.equal(read.status, 'approved');
  assert.equal(read.documents.length, REQUIRED_DOCUMENTS.length);

  const listed = await listRecords(admin);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].tutorId, 'tutor-1');

  const statuses = await verificationStatusMap(admin, ['tutor-1', 'tutor-2']);
  assert.equal(statuses.get('tutor-1').verified, true);
  assert.equal(statuses.has('tutor-2'), false);
});

test('a broken bucket reads as "not verified" instead of crashing', async () => {
  const admin = { storage: { from() { throw new Error('bucket missing'); } } };
  assert.equal(await readRecord(admin, 'tutor-1'), null);
  assert.deepEqual(await listRecords(admin), []);
  const statuses = await verificationStatusMap(admin, ['tutor-1']);
  assert.equal(statuses.size, 0);
});
