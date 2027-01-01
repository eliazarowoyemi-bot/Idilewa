import { recordActivityEvent } from './activityEvents.js';
import { sendAdminRecordingNotice } from './zoomAdminNotices.js';

/**
 * Zoom records every lesson in the cloud, so its recording webhooks are the
 * safeguarding paper trail. Each notice is written once, announced to the admin
 * console, and emailed; a replay of the same delivery never doubles it.
 */
export const RECORDING_EVENTS = Object.freeze([
  'recording.started',
  'recording.paused',
  'recording.resumed',
  'recording.stopped',
  'recording.completed',
  'recording.transcript_completed',
  'recording.deleted',
]);

const RECORDING_EVENT_SET = new Set(RECORDING_EVENTS);
const EMAIL_EVENTS = new Set(['recording.started', 'recording.completed']);

export function isRecordingEvent(event) {
  return RECORDING_EVENT_SET.has(event);
}

function text(value, limit = 200) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const candidate = String(value).trim();
  return candidate ? candidate.slice(0, limit) : null;
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** A person opens the lesson video, not whichever file Zoom lists first. */
function primaryRecordingFile(files) {
  const usable = (Array.isArray(files) ? files : []).filter((file) => file && typeof file === 'object');
  return usable.find((file) => file.status === 'completed' && /^MP4$/i.test(String(file.file_type || '')))
    || usable.find((file) => file.status === 'completed')
    || usable[0]
    || {};
}

function firstLink(files, key) {
  const usable = (Array.isArray(files) ? files : []).filter((file) => file && typeof file === 'object');
  const file = usable.find((entry) => typeof entry[key] === 'string' && entry[key].trim());
  return file ? file[key] : undefined;
}

export function buildRecordingNotice({ event, object = {}, meeting = {}, now = new Date() } = {}) {
  const files = Array.isArray(object?.recording_files) ? object.recording_files : [];
  const completed = primaryRecordingFile(files);
  return {
    meetingId: typeof meeting.id === 'string' ? meeting.id : null,
    zoomMeetingId: text(object?.id ?? meeting.zoom_meeting_id, 40) || '',
    event,
    recordingId: text(object?.recording_id ?? completed?.id, 120),
    fileType: text(completed?.file_type, 20),
    fileSize: number(completed?.file_size),
    playUrl: text(completed?.play_url ?? firstLink(files, 'play_url'), 2_000),
    shareUrl: text(completed?.share_url ?? firstLink(files, 'share_url'), 2_000),
    durationMinutes: number(object?.duration),
    topic: text(object?.topic, 200) || text(meeting.topic, 200),
    learnerName: text(meeting.learner_name, 120),
    startedAt: text(object?.start_time, 40),
    completedAt: event === 'recording.completed' ? (text(object?.end_time, 40) || now.toISOString()) : null,
  };
}

function activityTypeFor(event) {
  if (event === 'recording.started') return 'tutoring.recording_started';
  if (event === 'recording.completed') return 'tutoring.recording_completed';
  return '';
}

/**
 * Never throws into the webhook: a missing migration costs the notice row, not
 * the meeting, and the log says which happened.
 */
export async function saveRecordingNotice(admin, notice, { send = sendAdminRecordingNotice, env = process.env, meeting = null } = {}) {
  const saved = [];
  try {
    const { error } = await admin
      .from('lesson_recording_notices')
      .upsert({
        meeting_id: notice.meetingId,
        zoom_meeting_id: notice.zoomMeetingId,
        event: notice.event,
        recording_id: notice.recordingId,
        file_type: notice.fileType,
        file_size: notice.fileSize,
        play_url: notice.playUrl,
        share_url: notice.shareUrl,
        duration_minutes: notice.durationMinutes,
        topic: notice.topic,
        learner_name: notice.learnerName,
        started_at: notice.startedAt,
        completed_at: notice.completedAt,
      }, { onConflict: 'zoom_meeting_id,event,recording_id', ignoreDuplicates: true });
    if (error) throw error;
    saved.push(notice);
  } catch (error) {
    console.error('[zoom/webhook] The recording notice could not be saved.', error);
  }

  if (EMAIL_EVENTS.has(notice.event)) {
    await send({ meeting: meeting || { topic: notice.topic, learner_name: notice.learnerName }, notice, env });
  }
  return saved.length > 0;
}

export async function handleRecordingEvent({ admin, meeting, event, object, req, env = process.env, send }) {
  const notice = buildRecordingNotice({ event, object, meeting });
  await saveRecordingNotice(admin, notice, { send, env, meeting });
  const eventType = activityTypeFor(event);
  if (!eventType) return notice;
  await recordActivityEvent(admin, {
    actorId: meeting?.educator_id,
    actorRole: 'educator',
    eventType,
    entityType: 'educator_zoom_meeting',
    entityId: meeting?.id,
    route: '/api/zoom/webhook',
    source: 'webhook',
    metadata: {
      zoomMeetingId: notice.zoomMeetingId,
      durationMinutes: meeting?.duration_minutes,
      scheduledAt: meeting?.start_at,
    },
    dedupeKey: `zoom-${notice.event}:${meeting?.id}`,
  }, req);
  return notice;
}
