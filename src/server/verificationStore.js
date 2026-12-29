/**
 * Tutor verification records.
 *
 * The project has no SQL migration runner available at runtime, so each tutor's
 * verification file is a JSON document in the private `tutor-verification`
 * bucket. Only the server touches the bucket: the browser receives the derived
 * badge, never a document path, a reviewer note or an identity value.
 *
 * Two rungs, in this order:
 *   verified — the tutor submitted the application and every required document
 *              is on file, with nothing sent back for changes. No fee, and no
 *              reviewer approval needed: submitting everything is the bar.
 *   badged   — a verified tutor who has also paid the one-off £5 fee. Only a
 *              badged tutor carries the badge (the blue tick).
 * Teaching is stricter than both: it still needs the reviewer's per-audience
 * approval, so neither rung on its own lets anyone near a child's lessons.
 */

export const VERIFICATION_BUCKET = 'tutor-verification';

export const STATUSES = Object.freeze([
  'draft',
  'submitted',
  'in_review',
  'changes_requested',
  'approved',
  'rejected',
  'suspended',
]);

export const AUDIENCES = Object.freeze(['child', 'adult']);

export const REQUIRED_DOCUMENTS = Object.freeze([
  { id: 'identity', label: 'Photo ID', hint: 'Passport, national ID or another accepted government ID.' },
  { id: 'qualification', label: 'Language or teaching qualification', hint: 'A certificate, degree or equivalent evidence of your teaching ability.' },
  { id: 'teaching', label: 'Teaching demonstration', hint: 'A short recorded lesson, or an observed session with feedback.' },
  { id: 'references', label: 'Two references', hint: 'Referees who can speak to your teaching and your conduct with children.' },
  { id: 'safeguarding', label: 'Safeguarding training', hint: 'Child protection training completed within the last two years.' },
  { id: 'screening', label: 'Background screening', hint: 'Police or enhanced criminal record check valid in your country.' },
]);

export const DOCUMENT_IDS = Object.freeze(REQUIRED_DOCUMENTS.map((document) => document.id));

export const REVIEW_WINDOW_DAYS = 180;

const DAY_MS = 86_400_000;

export function emptyRecord(tutorId) {
  return {
    tutorId,
    status: 'draft',
    country: '',
    scope: '',
    documents: [],
    fee: { paidAt: null, amountMinorUnits: 500, currency: 'GBP', reference: null },
    checks: {},
    adultApproved: false,
    childApproved: false,
    submittedAt: null,
    reviewedAt: null,
    expiresAt: null,
    revision: 0,
    history: [],
  };
}

/** Older or hand-written records must not break the derived flags. */
export function normalizeRecord(tutorId, raw) {
  const base = emptyRecord(tutorId);
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    tutorId,
    status: STATUSES.includes(raw.status) ? raw.status : 'draft',
    documents: Array.isArray(raw.documents) ? raw.documents.filter((item) => item && DOCUMENT_IDS.includes(item.id)) : [],
    fee: { ...base.fee, ...(raw.fee && typeof raw.fee === 'object' ? raw.fee : {}) },
    checks: raw.checks && typeof raw.checks === 'object' ? raw.checks : {},
    history: Array.isArray(raw.history) ? raw.history.slice(0, 50) : [],
  };
}

export function missingDocuments(record) {
  const present = new Set((record?.documents || []).filter((item) => item?.path).map((item) => item.id));
  return REQUIRED_DOCUMENTS.filter((document) => !present.has(document.id)).map((document) => document.id);
}

/** New uploads replace the same document id and keep the rest on file. */
export function mergeDocuments(existing = [], incoming = []) {
  const byId = new Map();
  for (const item of existing) {
    if (item?.id && item?.path) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item?.id && item?.path) byId.set(item.id, item);
  }
  return [...byId.values()];
}

export function feeIsPaid(record) {
  return Boolean(record?.fee?.paidAt);
}

export function reviewIsCurrent(record, now = Date.now()) {
  if (!record?.expiresAt) return record?.status === 'approved';
  const expiry = Date.parse(record.expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

/**
 * Statuses where the tutor has submitted and nothing has been sent back.
 * A draft never counts, and changes_requested, rejected or suspended mean the
 * documents are not compliant however many files are sitting in the bucket.
 */
const SUBMITTED_STATUSES = new Set(['submitted', 'in_review', 'approved']);

/** Paperwork done: submitted, every document on file, nothing sent back. */
export function documentsCleared(record, now = Date.now()) {
  if (!record) return false;
  if (!SUBMITTED_STATUSES.has(record.status)) return false;
  if (missingDocuments(record).length > 0) return false;
  // An approved review carries a renewal window (safeguarding training ages
  // out), so a lapsed one drops back until the tutor renews it.
  if (record.status === 'approved') return reviewIsCurrent(record, now);
  return true;
}

/**
 * The single definition of "verified" used by the marketplace and the
 * dashboards. Keep every other check reading through this function.
 */
export function isVerified(record, now = Date.now()) {
  return documentsCleared(record, now);
}

/** Verified and paid: the only tutors who carry the badge. */
export function isBadged(record, now = Date.now()) {
  return documentsCleared(record, now) && feeIsPaid(record);
}

export function teachingPermission(record, audience, now = Date.now()) {
  if (!isBadged(record, now)) return false;
  if (audience === 'child') return record.childApproved === true;
  if (audience === 'adult') return record.adultApproved === true;
  return false;
}

/** What the browser is allowed to know about a tutor's verification. */
export function publicVerification(record, now = Date.now()) {
  const verified = isVerified(record, now);
  const badged = isBadged(record, now);
  return {
    verified,
    badged,
    badge: badged ? 'Blue tick' : '',
    statusLabel: badged ? 'Documents approved and fee paid' : verified ? 'Documents approved' : '',
    permission: {
      child: teachingPermission(record, 'child', now),
      adult: teachingPermission(record, 'adult', now),
    },
    reviewedAt: verified ? record.reviewedAt || null : null,
  };
}

/** The tutor's own view: adds progress detail but never document contents. */
export function ownVerification(record) {
  const missing = missingDocuments(record);
  return {
    ...publicVerification(record),
    status: record.status,
    country: record.country || '',
    scope: record.scope || '',
    submittedAt: record.submittedAt || null,
    expiresAt: record.expiresAt || null,
    revision: record.revision || 0,
    fee: {
      paid: feeIsPaid(record),
      paidAt: record.fee?.paidAt || null,
      amountMinorUnits: record.fee?.amountMinorUnits ?? 500,
      currency: record.fee?.currency || 'GBP',
    },
    documents: REQUIRED_DOCUMENTS.map((document) => {
      const saved = (record.documents || []).find((item) => item.id === document.id && item.path);
      return {
        id: document.id,
        label: document.label,
        hint: document.hint,
        uploaded: Boolean(saved),
        fileName: saved?.fileName || '',
        uploadedAt: saved?.uploadedAt || null,
      };
    }),
    checks: Object.fromEntries(REQUIRED_DOCUMENTS.map((document) => [
      document.id,
      {
        status: record.checks?.[document.id]?.status || 'not_reviewed',
        reviewedAt: record.checks?.[document.id]?.at || null,
      },
    ])),
    missingDocuments: missing,
    history: (record.history || []).slice(0, 20).map((entry) => ({
      at: entry.at,
      action: entry.action,
      note: typeof entry.note === 'string' ? entry.note.slice(0, 300) : '',
    })),
  };
}

export function recordPath(tutorId) {
  return `${tutorId}.json`;
}

async function readJson(admin, path) {
  const { data, error } = await admin.storage.from(VERIFICATION_BUCKET).download(path);
  if (error || !data) return null;
  try {
    const text = typeof data === 'string' ? data : await data.text();
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function readRecord(admin, tutorId) {
  if (!tutorId) return null;
  try {
    const raw = await readJson(admin, recordPath(tutorId));
    return raw ? normalizeRecord(tutorId, raw) : null;
  } catch {
    return null;
  }
}

// Short-lived status cache used by dashboards that check many tutors at once.
// Only callers that pass `cacheMs` use it, and a record write clears the entry.
const STATUS_CACHE = new Map();

export async function writeRecord(admin, tutorId, record) {
  STATUS_CACHE.delete(tutorId);
  const body = JSON.stringify(normalizeRecord(tutorId, record));
  const { error } = await admin.storage
    .from(VERIFICATION_BUCKET)
    .upload(recordPath(tutorId), new Blob([body], { type: 'application/json' }), {
      upsert: true,
      contentType: 'application/json',
    });
  if (error) throw new Error('The verification record could not be saved.');
  STATUS_CACHE.delete(tutorId);
  return normalizeRecord(tutorId, JSON.parse(body));
}

export async function listRecords(admin, { limit = 200 } = {}) {
  try {
    const { data, error } = await admin.storage.from(VERIFICATION_BUCKET).list('', { limit });
    if (error || !Array.isArray(data)) return [];
    const names = data
      .map((item) => item?.name)
      .filter((name) => typeof name === 'string' && name.endsWith('.json'));
    const records = await Promise.all(names.map(async (name) => {
      const raw = await readJson(admin, name);
      const tutorId = name.slice(0, -'.json'.length);
      return raw ? normalizeRecord(tutorId, raw) : null;
    }));
    return records.filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Map of tutorId → public verification flags, for the existing dashboards.
 * Pass `{ cacheMs }` to reuse recent statuses for a short time.
 */
export async function verificationStatusMap(admin, tutorIds = [], options = {}) {
  const wanted = [...new Set(tutorIds.filter(Boolean))].slice(0, 60);
  if (!wanted.length) return new Map();
  const cacheMs = Number.isFinite(Number(options.cacheMs)) ? Math.max(0, Number(options.cacheMs)) : 0;
  const now = Date.now();
  const entries = await Promise.all(wanted.map(async (tutorId) => {
    if (cacheMs > 0) {
      const cached = STATUS_CACHE.get(tutorId);
      if (cached && cached.expiresAt > now) return cached.value ? [tutorId, cached.value] : null;
    }
    const record = await readRecord(admin, tutorId);
    const value = record ? publicVerification(record) : null;
    if (cacheMs > 0) STATUS_CACHE.set(tutorId, { value, expiresAt: now + cacheMs });
    return value ? [tutorId, value] : null;
  }));
  return new Map(entries.filter(Boolean));
}

export function appendHistory(record, action, note = '', actor = 'system') {
  record.history = [
    { at: new Date().toISOString(), action, note: String(note || '').slice(0, 300), actor },
    ...(record.history || []),
  ].slice(0, 50);
  return record;
}

export function expiryFrom(now = Date.now()) {
  return new Date(now + REVIEW_WINDOW_DAYS * DAY_MS).toISOString();
}
