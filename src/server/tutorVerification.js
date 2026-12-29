/**
 * Tutor verification endpoints.
 *
 * GET  /api/verification/status      the signed-in tutor's own record
 * POST /api/verification/upload-url  signed URL for one evidence file
 * POST /api/verification/submit      send the application for review
 * POST /api/verification/fee         start the £5 verification checkout
 * POST /api/verification/fee-confirm confirm the checkout with Stripe
 * GET  /api/verification/config      what this deployment can offer
 * GET  /api/verification/queue       reviewer list (admin key)
 * POST /api/verification/review      reviewer decision (admin key)
 */
import crypto from 'node:crypto';
import {
  DOCUMENT_IDS,
  REQUIRED_DOCUMENTS,
  appendHistory,
  emptyRecord,
  expiryFrom,
  feeIsPaid,
  mergeDocuments,
  missingDocuments,
  ownVerification,
  readRecord,
  writeRecord,
  listRecords,
} from './verificationStore.js';
import { createGuardianAdmin, GuardianConsentError, readJsonBody } from './guardianConsent.js';
import { requireAuthenticatedProfile, sendApiJson } from './authenticatedRequest.js';
import { createStripeClient, getCheckoutOrigin, readStripeSecretKey } from './billing.js';

export const TUTOR_ROLES = ['educator', 'tutor'];
export const VERIFICATION_FEE_MINOR_UNITS = 500;
export const VERIFICATION_CURRENCY = 'GBP';

const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];
const SCOPES = ['child', 'adult', 'both'];
const ADMIN_HEADER = 'x-verification-admin';
const DOCUMENT_PATH = /^documents\/[A-Za-z0-9-]{8,64}\/[A-Za-z0-9._-]{1,120}$/;

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function adminKeyConfigured(env = process.env) {
  return Boolean(clean(env.VERIFICATION_ADMIN_KEY));
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function isReviewer(req, env = process.env) {
  const expected = clean(env.VERIFICATION_ADMIN_KEY);
  if (!expected) return false;
  const header = req.headers?.[ADMIN_HEADER] || req.headers?.[ADMIN_HEADER.toUpperCase()];
  return timingSafeEqual(header, expected);
}

function requireReviewer(req) {
  if (!adminKeyConfigured()) {
    throw new GuardianConsentError(503, 'Reviewer access is not configured for this deployment yet.');
  }
  if (!isReviewer(req)) throw new GuardianConsentError(401, 'That reviewer key is not valid.');
}

function readDocumentId(value) {
  const id = clean(value);
  return DOCUMENT_IDS.includes(id) ? id : '';
}

function extensionFor(fileName) {
  const match = clean(fileName).toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const extension = match?.[1] || '';
  return ALLOWED_EXTENSIONS.includes(extension) ? extension : '';
}

export function normalizeDocuments(tutorId, documents) {
  if (!Array.isArray(documents)) return [];
  const byId = new Map();
  for (const item of documents) {
    const id = readDocumentId(item?.id);
    const path = clean(item?.path);
    if (!id || !path) continue;
    if (!DOCUMENT_PATH.test(path) || !path.startsWith(`documents/${tutorId}/`)) continue;
    if (!ALLOWED_EXTENSIONS.includes(path.split('.').pop()?.toLowerCase() || '')) continue;
    byId.set(id, {
      id,
      path,
      fileName: clean(item?.fileName).slice(0, 120),
      uploadedAt: new Date().toISOString(),
    });
  }
  return [...byId.values()];
}

export function validateApplication(body) {
  const country = clean(body?.country);
  const scope = clean(body?.scope).toLowerCase();
  const documents = Array.isArray(body?.documents) ? body.documents : [];
  const errors = {};
  if (country.length < 2 || country.length > 80) errors.country = 'Choose the country you teach from.';
  if (!SCOPES.includes(scope)) errors.scope = 'Choose whether you teach children, adults or both.';
  if (!documents.length) errors.documents = 'Add at least one document before sending the application.';
  return { ok: Object.keys(errors).length === 0, errors };
}

async function loadOwnRecord(admin, tutorId) {
  return (await readRecord(admin, tutorId)) || emptyRecord(tutorId);
}

function respond(res, statusCode, record) {
  return sendApiJson(res, statusCode, {
    verification: ownVerification(record),
    requirements: REQUIRED_DOCUMENTS,
    fee: {
      amountMinorUnits: VERIFICATION_FEE_MINOR_UNITS,
      currency: VERIFICATION_CURRENCY,
    },
  });
}

async function statusHandler(req, res) {
  const { admin, profile } = await requireAuthenticatedProfile(req, TUTOR_ROLES);
  const record = await loadOwnRecord(admin, profile.id);
  return respond(res, 200, record);
}

async function uploadUrlHandler(req, res) {
  const { admin, profile } = await requireAuthenticatedProfile(req, TUTOR_ROLES);
  const body = readJsonBody(req);
  const documentId = readDocumentId(body.documentId);
  if (!documentId) throw new GuardianConsentError(400, 'Choose a document type to upload.');
  const extension = extensionFor(body.fileName);
  if (!extension) throw new GuardianConsentError(400, 'Upload a PDF, JPG, PNG or WEBP file.');

  const path = `documents/${profile.id}/${documentId}-${Date.now()}.${extension}`;
  const { data, error } = await admin.storage
    .from('tutor-verification')
    .createSignedUploadUrl(path);
  if (error || !data?.token) {
    throw new GuardianConsentError(503, 'The upload link could not be created. Try again in a moment.');
  }
  return sendApiJson(res, 200, {
    path: data.path || path,
    token: data.token,
    documentId,
    maxBytes: 4 * 1024 * 1024,
    accepted: ALLOWED_EXTENSIONS.map((value) => `.${value}`),
  });
}

async function submitHandler(req, res) {
  const { admin, profile } = await requireAuthenticatedProfile(req, TUTOR_ROLES);
  const body = readJsonBody(req);
  const result = validateApplication(body);
  if (!result.ok) return sendApiJson(res, 400, { error: 'Check the application details.', errors: result.errors });

  const existing = await loadOwnRecord(admin, profile.id);
  if (existing.status === 'suspended' || existing.status === 'rejected') {
    throw new GuardianConsentError(403, 'This application is closed. Contact support to reopen it.');
  }

  const documents = mergeDocuments(existing.documents, normalizeDocuments(profile.id, body.documents));
  if (!documents.length) {
    throw new GuardianConsentError(400, 'Upload your documents again before sending the application.');
  }

  const record = {
    ...existing,
    country: clean(body.country),
    scope: clean(body.scope).toLowerCase(),
    documents,
    status: 'submitted',
    submittedAt: new Date().toISOString(),
    revision: (existing.revision || 0) + 1,
  };
  appendHistory(record, 'Application submitted', `${documents.length} of ${REQUIRED_DOCUMENTS.length} documents attached.`, 'tutor');
  const saved = await writeRecord(admin, profile.id, record);
  return respond(res, 200, saved);
}

async function feeHandler(req, res) {
  const { profile } = await requireAuthenticatedProfile(req, TUTOR_ROLES);
  if (!readStripeSecretKey()) {
    throw new GuardianConsentError(503, 'Card payment is not available right now. Try again later.');
  }
  const origin = getCheckoutOrigin(req);
  const stripe = createStripeClient();
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: VERIFICATION_CURRENCY.toLowerCase(),
        unit_amount: VERIFICATION_FEE_MINOR_UNITS,
        product_data: {
          name: 'Ìdíléwa tutor verification fee',
          description: 'One-off £5 fee covering identity, document and safeguarding review.',
        },
      },
    }],
    ...(profile.email ? { customer_email: profile.email } : {}),
    client_reference_id: profile.id,
    metadata: { kind: 'tutor_verification', tutor_id: profile.id },
    success_url: `${origin}/tutor-verification?fee=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/tutor-verification?fee=cancelled`,
  });
  if (!session?.url) throw new GuardianConsentError(502, 'Stripe did not return a checkout page.');
  return sendApiJson(res, 200, {
    url: session.url,
    sessionId: session.id,
    amountMinorUnits: VERIFICATION_FEE_MINOR_UNITS,
    currency: VERIFICATION_CURRENCY,
  });
}

async function feeConfirmHandler(req, res) {
  const { admin, profile } = await requireAuthenticatedProfile(req, TUTOR_ROLES);
  const body = readJsonBody(req);
  const sessionId = clean(body.sessionId);
  if (!/^cs_(test_|live_)?[A-Za-z0-9]+$/.test(sessionId)) {
    throw new GuardianConsentError(400, 'The checkout reference is not valid.');
  }
  const stripe = createStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const ownedByTutor = session?.metadata?.tutor_id === profile.id && session?.metadata?.kind === 'tutor_verification';
  if (!ownedByTutor) throw new GuardianConsentError(403, 'That payment belongs to another application.');
  if (session.payment_status !== 'paid') {
    throw new GuardianConsentError(409, 'Stripe has not confirmed this payment yet.');
  }

  const record = await loadOwnRecord(admin, profile.id);
  if (!feeIsPaid(record)) {
    record.fee = {
      paidAt: new Date().toISOString(),
      amountMinorUnits: Number(session.amount_total) || VERIFICATION_FEE_MINOR_UNITS,
      currency: String(session.currency || 'gbp').toUpperCase(),
      reference: session.id,
    };
    appendHistory(record, 'Verification fee paid', `${record.fee.currency} ${(record.fee.amountMinorUnits / 100).toFixed(2)}`, 'tutor');
    await writeRecord(admin, profile.id, record);
    try {
      await admin.from('payments').insert({
        parent_user_id: profile.id,
        plan: 'tutor-verification',
        billing_period: 'one_off',
        amount_minor_units: record.fee.amountMinorUnits,
        currency: record.fee.currency.toLowerCase(),
        idempotency_key: `tutor-verification-${profile.id}-${session.id}`,
        stripe_checkout_session_id: session.id,
        status: 'paid',
        receipt_status: 'issued',
        paid_at: record.fee.paidAt,
      });
    } catch {
      // The verification record is the source of truth; the ledger row is a nicety.
    }
  }
  return respond(res, 200, record);
}

function configHandler(req, res) {
  return sendApiJson(res, 200, {
    stripeConfigured: Boolean(readStripeSecretKey()),
    reviewerConfigured: adminKeyConfigured(),
    fee: { amountMinorUnits: VERIFICATION_FEE_MINOR_UNITS, currency: VERIFICATION_CURRENCY },
    documents: REQUIRED_DOCUMENTS,
  }, {
    cacheControl: 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
  });
}

async function queueHandler(req, res) {
  requireReviewer(req);
  const admin = createGuardianAdmin();
  const records = await listRecords(admin);
  const pending = records.filter((record) => ['submitted', 'in_review', 'changes_requested', 'approved', 'suspended'].includes(record.status));
  const ids = pending.map((record) => record.tutorId);
  let names = new Map();
  if (ids.length) {
    const { data } = await admin.from('profiles').select('id,name,email').in('id', ids);
    names = new Map((data || []).map((row) => [row.id, row]));
  }
  return sendApiJson(res, 200, {
    applications: pending.map((record) => ({
      tutorId: record.tutorId,
      name: names.get(record.tutorId)?.name || 'Tutor',
      email: names.get(record.tutorId)?.email || '',
      status: record.status,
      country: record.country,
      scope: record.scope,
      revision: record.revision,
      submittedAt: record.submittedAt,
      feePaid: feeIsPaid(record),
      documentsOnFile: (record.documents || []).length,
      missingDocuments: missingDocuments(record),
      checks: record.checks || {},
      adultApproved: record.adultApproved === true,
      childApproved: record.childApproved === true,
      expiresAt: record.expiresAt,
    })),
  });
}

const REVIEW_ACTIONS = ['approve-check', 'request-changes', 'approve-teaching', 'reject', 'suspend'];

async function reviewHandler(req, res) {
  requireReviewer(req);
  const body = readJsonBody(req);
  const tutorId = clean(body.tutorId);
  const action = clean(body.action);
  const note = clean(body.note).slice(0, 300);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(tutorId)) throw new GuardianConsentError(400, 'Choose an application to review.');
  if (!REVIEW_ACTIONS.includes(action)) throw new GuardianConsentError(400, 'Choose a review action.');

  const admin = createGuardianAdmin();
  const record = await readRecord(admin, tutorId);
  if (!record) throw new GuardianConsentError(404, 'That application does not exist.');

  if (action === 'approve-check') {
    const check = readDocumentId(body.check);
    if (!check) throw new GuardianConsentError(400, 'Choose which check to approve.');
    record.checks = { ...(record.checks || {}), [check]: { status: 'approved', at: new Date().toISOString(), note } };
    if (record.status === 'submitted') record.status = 'in_review';
    appendHistory(record, `Check approved · ${check}`, note, 'reviewer');
  }

  if (action === 'request-changes') {
    if (!note) throw new GuardianConsentError(400, 'Explain what the tutor needs to change.');
    record.status = 'changes_requested';
    appendHistory(record, 'Changes requested', note, 'reviewer');
  }

  if (action === 'approve-teaching') {
    const audience = clean(body.audience).toLowerCase();
    if (!['child', 'adult'].includes(audience)) throw new GuardianConsentError(400, 'Choose child or adult teaching.');
    if (!feeIsPaid(record)) throw new GuardianConsentError(409, 'The £5 verification fee has not been paid.');
    const missing = missingDocuments(record);
    if (missing.length) throw new GuardianConsentError(409, `Documents still missing: ${missing.join(', ')}.`);
    const unapproved = DOCUMENT_IDS.filter((id) => record.checks?.[id]?.status !== 'approved');
    if (unapproved.length) throw new GuardianConsentError(409, `Checks still open: ${unapproved.join(', ')}.`);
    if (audience === 'child') record.childApproved = true;
    else record.adultApproved = true;
    record.status = 'approved';
    record.reviewedAt = new Date().toISOString();
    record.expiresAt = expiryFrom();
    appendHistory(record, `Teaching permission granted · ${audience}`, note, 'reviewer');
  }

  if (action === 'reject' || action === 'suspend') {
    if (!note) throw new GuardianConsentError(400, 'Record a reason for this decision.');
    record.status = action === 'reject' ? 'rejected' : 'suspended';
    record.adultApproved = false;
    record.childApproved = false;
    record.expiresAt = null;
    appendHistory(record, action === 'reject' ? 'Application rejected' : 'Verification suspended', note, 'reviewer');
  }

  const saved = await writeRecord(admin, tutorId, record);
  return sendApiJson(res, 200, { ok: true, application: ownVerification(saved) });
}

export default async function tutorVerificationHandler(req, res, action = '') {
  try {
    if (action === 'status') return await statusHandler(req, res);
    if (action === 'upload-url') return await uploadUrlHandler(req, res);
    if (action === 'submit') return await submitHandler(req, res);
    if (action === 'fee') return await feeHandler(req, res);
    if (action === 'fee-confirm') return await feeConfirmHandler(req, res);
    if (action === 'config') return configHandler(req, res);
    if (action === 'queue') return await queueHandler(req, res);
    if (action === 'review') return await reviewHandler(req, res);
    return sendApiJson(res, 404, { error: 'Verification endpoint not found.' });
  } catch (error) {
    const statusCode = Number(error?.statusCode) || 500;
    const message = error?.statusCode
      ? error.message
      : 'The verification request could not be completed.';
    if (!error?.statusCode) console.error('[verification]', error?.message);
    return sendApiJson(res, statusCode, { error: message });
  }
}
