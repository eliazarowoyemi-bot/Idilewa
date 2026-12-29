import { randomUUID } from 'node:crypto';
import {
  GuardianConsentError,
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { createGuardianAdmin } from './guardianConsent.js';
import { adminKeyConfigured, isReviewer } from './tutorVerification.js';
import { mapWithConcurrency } from './concurrency.js';

export const RECORDING_BUCKET = 'lesson-recordings';
export const RETENTION_DAYS = 30;
export const MAX_PART_BYTES = 48 * 1024 * 1024;
export const MAX_PART_SECONDS = 10 * 60;
export const MAX_PARTS = 60;
export const RECORDING_ROLES = ['educator', 'tutor', 'parent', 'child', 'adult'];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PART_PATTERN = /^part-(\d{2})\.(webm|json)$/;

export function partLabel(index) {
  return `part-${String(index).padStart(2, '0')}`;
}

export function partPath(meetingId, recordingId, index) {
  return `${meetingId}/${recordingId}/${partLabel(index)}.webm`;
}

export function partMetadataPath(meetingId, recordingId, index) {
  return `${meetingId}/${recordingId}/${partLabel(index)}.json`;
}

export function retentionUntil(now = Date.now()) {
  return new Date(now + RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
}

export function readPartName(name) {
  const match = PART_PATTERN.exec(String(name || ''));
  if (!match) return null;
  return { index: Number(match[1]), kind: match[2] };
}

// A recording needs the tutor and the learner side of the lesson to have agreed.
export function consentSatisfied(people, meeting) {
  const list = (Array.isArray(people) ? people : []).filter(Boolean);
  if (!list.length) return false;
  const email = (value) => String(value || '').trim().toLowerCase();
  const tutorAgreed = list.some((person) => person.id && person.id === meeting.educatorId);
  const learnerAgreed = list.some((person) => {
    if (person.id && person.id === meeting.childId) return true;
    const personEmail = email(person.email);
    if (!personEmail) return false;
    return personEmail === email(meeting.childEmail) || personEmail === email(meeting.parentEmail);
  });
  return tutorAgreed && learnerAgreed;
}

export function groupParts(files) {
  const parts = new Map();
  for (const file of Array.isArray(files) ? files : []) {
    const parsed = readPartName(file?.name);
    if (!parsed) continue;
    const part = parts.get(parsed.index) || { index: parsed.index, fileName: '', sizeBytes: 0 };
    if (parsed.kind === 'webm') {
      part.fileName = file.name;
      part.sizeBytes = Number(file?.metadata?.size) || 0;
    }
    parts.set(parsed.index, part);
  }
  return [...parts.values()]
    .filter((part) => part.fileName)
    .sort((a, b) => a.index - b.index);
}

function requireUuid(value, message) {
  const id = String(value || '').trim();
  if (!UUID_PATTERN.test(id)) throw new GuardianConsentError(400, message);
  return id;
}

async function loadMeeting(admin, meetingId) {
  const { data, error } = await admin
    .from('educator_zoom_meetings')
    .select('id,educator_id,child_id,topic,learner_name,parent_email,child_email')
    .eq('id', meetingId)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'This lesson could not be loaded.');
  return data || null;
}

function isParty(meeting, profile) {
  const email = String(profile?.email || '').trim().toLowerCase();
  return profile?.id === meeting.educator_id
    || profile?.id === meeting.child_id
    || (email !== '' && (email === String(meeting.child_email || '').toLowerCase()
      || email === String(meeting.parent_email || '').toLowerCase()));
}

function meetingConsentShape(meeting) {
  return {
    educatorId: meeting.educator_id,
    childId: meeting.child_id,
    childEmail: meeting.child_email,
    parentEmail: meeting.parent_email,
  };
}

async function resolveConsent(admin, consent) {
  const entries = (Array.isArray(consent) ? consent : [])
    .slice(0, 8)
    .map((entry) => ({
      id: String(entry?.id || ''),
      name: String(entry?.name || '').slice(0, 60),
      agreedAt: String(entry?.agreedAt || '').slice(0, 40),
    }))
    .filter((entry) => UUID_PATTERN.test(entry.id));
  if (!entries.length) return [];
  const { data } = await admin
    .from('profiles')
    .select('id,email,role,name')
    .in('id', entries.map((entry) => entry.id));
  const byId = new Map((data || []).map((profile) => [profile.id, profile]));
  return entries.map((entry) => {
    const profile = byId.get(entry.id);
    return {
      ...entry,
      name: entry.name || profile?.name || '',
      email: profile?.email || '',
      role: profile?.role || '',
    };
  });
}

async function requireConsent(admin, meeting, consent) {
  const people = await resolveConsent(admin, consent);
  if (!consentSatisfied(people, meetingConsentShape(meeting))) {
    throw new GuardianConsentError(403, 'Everyone in the lesson has to agree before recording starts.');
  }
  return people;
}

function readIndex(value) {
  const index = Number(value);
  if (!Number.isInteger(index) || index < 1 || index > MAX_PARTS) {
    throw new GuardianConsentError(400, 'Choose a valid recording part.');
  }
  return index;
}

async function createUpload(admin, meeting, profile, body) {
  const index = readIndex(body.index);
  const autoRecorded = body.auto === true;
  const people = autoRecorded ? [] : await requireConsent(admin, meeting, body.consent);
  const recordingId = UUID_PATTERN.test(String(body.recordingId || '')) ? String(body.recordingId) : randomUUID();
  const path = partPath(meeting.id, recordingId, index);
  const { data, error } = await admin.storage.from(RECORDING_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.token) {
    throw new GuardianConsentError(503, 'The recording could not be saved right now.');
  }
  return {
    recordingId,
    index,
    path,
    token: data.token,
    retentionUntil: retentionUntil(),
    autoRecorded,
    consent: people.map(({ id, name, role }) => ({ id, name, role })),
    savedBy: profile.id,
  };
}

async function completePart(admin, meeting, profile, body) {
  const recordingId = requireUuid(body.recordingId, 'Choose a valid recording.');
  const index = readIndex(body.index);
  const sizeBytes = Number(body.sizeBytes) || 0;
  const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds) || 0));
  if (sizeBytes < 1 || sizeBytes > MAX_PART_BYTES) {
    throw new GuardianConsentError(413, 'That recording part is too large to keep.');
  }
  if (durationSeconds > MAX_PART_SECONDS) {
    throw new GuardianConsentError(413, 'That recording part is longer than a lesson part should be.');
  }
  const autoRecorded = body.auto === true;
  const people = autoRecorded ? [] : await requireConsent(admin, meeting, body.consent);
  const metadata = {
    meetingId: meeting.id,
    recordingId,
    index,
    autoRecorded,
    topic: meeting.topic,
    learnerName: meeting.learner_name,
    educatorId: meeting.educator_id,
    childId: meeting.child_id,
    mimeType: String(body.mimeType || 'video/webm').slice(0, 60),
    sizeBytes,
    durationSeconds,
    startedAt: String(body.startedAt || '').slice(0, 40),
    endedAt: String(body.endedAt || '').slice(0, 40),
    consent: people.map(({ id, name, role, agreedAt }) => ({ id, name, role, agreedAt })),
    retentionUntil: retentionUntil(),
    savedBy: { id: profile.id, name: profile.name || '', role: profile.role || '' },
    createdAt: new Date().toISOString(),
  };
  const { error } = await admin.storage
    .from(RECORDING_BUCKET)
    .upload(partMetadataPath(meeting.id, recordingId, index), new Blob([JSON.stringify(metadata)], { type: 'application/json' }), {
      contentType: 'application/json',
      upsert: true,
    });
  if (error) {
    throw new GuardianConsentError(503, 'The recording details could not be saved.');
  }
  return { ok: true, recordingId, index, autoRecorded, retentionUntil: metadata.retentionUntil };
}

async function listRecordings(admin, meeting, req) {
  const { data: folders, error } = await admin.storage.from(RECORDING_BUCKET).list(meeting.id, { limit: 100 });
  if (error) throw new GuardianConsentError(503, 'The lesson recordings could not be listed.');

  const recordings = (await mapWithConcurrency(
    (folders || []).filter((folder) => UUID_PATTERN.test(String(folder?.name || ''))),
    6,
    async (folder) => {
      const { data: files } = await admin.storage
        .from(RECORDING_BUCKET)
        .list(`${meeting.id}/${folder.name}`, { limit: 200 });
      const parts = groupParts(files || []);
      if (!parts.length) return null;

      // One signed-URL call per recording, not one per part.
      const paths = parts.map((part) => `${meeting.id}/${folder.name}/${part.fileName}`);
      let signedRows = [];
      try {
        const { data } = await admin.storage
          .from(RECORDING_BUCKET)
          .createSignedUrls(paths, 3600);
        signedRows = Array.isArray(data) ? data : [];
      } catch (_) {
        signedRows = [];
      }
      const signed = signedRows
        .map((row, index) => (row?.signedUrl ? { ...parts[index], url: row.signedUrl } : null))
        .filter(Boolean);
      if (!signed.length) return null;

      let meta = null;
      try {
        const { data: file } = await admin.storage
          .from(RECORDING_BUCKET)
          .download(partMetadataPath(meeting.id, folder.name, signed[0].index));
        if (file) meta = JSON.parse(await file.text());
      } catch (_) {
        meta = null;
      }

      return {
        recordingId: folder.name,
        topic: meta?.topic || meeting.topic,
        learnerName: meta?.learnerName || meeting.learner_name,
        retentionUntil: meta?.retentionUntil || retentionUntil(),
        autoRecorded: meta?.autoRecorded === true,
        consent: Array.isArray(meta?.consent) ? meta.consent : [],
        parts: signed,
        totalBytes: signed.reduce((sum, part) => sum + (Number(part.sizeBytes) || 0), 0),
        seconds: signed.reduce((sum, part) => sum + (Number(meta?.durationSeconds) || 0), 0),
      };
    },
  )).filter(Boolean);

  recordings.sort((a, b) => String(b.recordingId).localeCompare(String(a.recordingId)));
  return { meetingId: meeting.id, topic: meeting.topic, learnerName: meeting.learner_name, recordings };
}

async function listAllRecordings(admin) {
  const { data: folders, error } = await admin.storage.from(RECORDING_BUCKET).list('', { limit: 200 });
  if (error) throw new GuardianConsentError(503, 'The lesson recordings could not be listed.');
  const ids = (folders || [])
    .map((folder) => String(folder?.name || ''))
    .filter((name) => UUID_PATTERN.test(name));
  if (!ids.length) return { lessons: [] };

  // One meeting query for every folder, instead of one query per folder.
  const { data: meetings, error: meetingError } = await admin
    .from('educator_zoom_meetings')
    .select('id,educator_id,child_id,topic,learner_name,parent_email,child_email')
    .in('id', ids);
  if (meetingError) throw new GuardianConsentError(503, 'The lesson recordings could not be loaded.');
  const meetingById = new Map((meetings || []).map((meeting) => [meeting.id, meeting]));

  const lessons = await mapWithConcurrency(ids, 6, async (id) => {
    const meeting = meetingById.get(id);
    if (!meeting) return null;
    const result = await listRecordings(admin, meeting, null);
    return result.recordings.length ? result : null;
  });
  return { lessons: lessons.filter(Boolean) };
}

export const config = { maxDuration: 20 };

export default async function handler(req, res) {
  try {
    // The Idilewa admin console reads recordings with the reviewer key. This is
    // the same server-only key that guards the tutor verification review routes.
    const hasAdminHeader = Boolean(req.headers?.['x-verification-admin'] || req.headers?.['X-Verification-Admin']);
    if (hasAdminHeader) {
      if (!adminKeyConfigured()) {
        return sendApiJson(res, 503, { error: 'Admin access is not configured for this deployment yet.' });
      }
      if (!isReviewer(req)) {
        return sendApiJson(res, 401, { error: 'That admin key is not valid.' });
      }
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return sendApiJson(res, 405, { error: 'Method not allowed.' });
      }
      const admin = createGuardianAdmin();
      const requested = String(req.query?.meeting || '').trim();
      if (requested) {
        const meeting = await loadMeeting(admin, requireUuid(requested, 'Choose a valid lesson.'));
        if (!meeting) return sendApiJson(res, 404, { error: 'This lesson was not found.' });
        return sendApiJson(res, 200, await listRecordings(admin, meeting, req));
      }
      return sendApiJson(res, 200, await listAllRecordings(admin));
    }

    const { admin, profile } = await requireAuthenticatedProfile(req, RECORDING_ROLES);
    const meetingId = req.method === 'GET'
      ? requireUuid(req.query?.meeting, 'Choose a valid lesson.')
      : '';
    if (req.method === 'GET') {
      const meeting = await loadMeeting(admin, meetingId);
      if (!meeting) return sendApiJson(res, 404, { error: 'This lesson was not found.' });
      if (!isParty(meeting, profile)) {
        return sendApiJson(res, 403, { error: 'Only the tutor and learner in this lesson can watch its recordings.' });
      }
      return sendApiJson(res, 200, await listRecordings(admin, meeting, req));
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return sendApiJson(res, 405, { error: 'Method not allowed.' });
    }

    const body = readJsonBody(req);
    const action = String(body.action || 'create');
    const meeting = await loadMeeting(admin, requireUuid(body.meetingId, 'Choose a valid lesson.'));
    if (!meeting) return sendApiJson(res, 404, { error: 'This lesson was not found.' });
    if (!isParty(meeting, profile)) {
      return sendApiJson(res, 403, { error: 'Only the tutor and learner in this lesson can record it.' });
    }

    if (action === 'create') {
      return sendApiJson(res, 200, await createUpload(admin, meeting, profile, body));
    }
    if (action === 'complete') {
      return sendApiJson(res, 200, await completePart(admin, meeting, profile, body));
    }
    return sendApiJson(res, 400, { error: 'Choose a valid recording action.' });
  } catch (error) {
    return sendApiFailure(res, error, 'lesson-recordings');
  }
}
