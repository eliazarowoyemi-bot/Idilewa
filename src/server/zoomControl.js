/**
 * The tutor's host actions, checked before they reach the child.
 *
 * Everything a tutor's hand does to a child's room arrives here: the screen
 * share request, the stop, the mute, the removal, the end for all, the
 * participant permissions. The room broadcasts them over realtime afterwards,
 * so what the child receives was written by this handler and not by the other
 * tab.
 *
 * The role is decided from the signed-in profile and the lesson row, never from
 * the request body: a learner who calls this endpoint with `action: 'mute-child'`
 * is refused, which is the whole point of the endpoint existing.
 */
import { readJsonBody, requireAuthenticatedProfile, sendApiFailure, sendApiJson } from './authenticatedRequest.js';
import { readSupabaseAdminConfig } from './supabaseAdminConfig.js';
import { HOST_CONTROL_KINDS, roomEvent } from '../zoomControlDock.js';
import { resolveLessonAccess } from './zoomSessionHandler.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL_ROLES = ['educator', 'tutor'];
const ACTION_SET = new Set(HOST_CONTROL_KINDS);
const MAX_NAME = 60;

function cleanName(value, limit = MAX_NAME) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text.slice(0, limit);
}

/** The room channel's name, matching `roomChannelName` in the browser. */
export function controlChannelName(roomId) {
  const id = String(roomId || '').trim().toLowerCase();
  return UUID_PATTERN.test(id) ? `lesson-room:${id}` : '';
}

/**
 * The payload is rebuilt from the allow-list in `zoomControlDock`, so nothing a
 * caller adds can travel further than the fields the room understands.
 */
export function buildControlEvent({ action, from, payload = {} } = {}) {
  const kind = String(action || '').trim();
  if (!ACTION_SET.has(kind)) return null;
  return roomEvent(kind, { ...(payload || {}), from: cleanName(from) });
}

async function broadcast(config, channel, event, fetchImpl = globalThis.fetch) {
  if (!config || !channel || !event) return false;
  try {
    const response = await fetchImpl(`${config.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify({ messages: [{ topic: channel, event: 'room', payload: event }] }),
    });
    return Boolean(response?.ok);
  } catch (error) {
    console.error('[zoom/control] The room could not be reached.', error?.message || error);
    return false;
  }
}

export default async function zoomControlHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    const room = String(body.room || '').trim();
    const action = String(body.action || '').trim();
    if (!UUID_PATTERN.test(room)) return sendApiJson(res, 400, { error: 'Choose a valid lesson room.' });
    if (!ACTION_SET.has(action)) return sendApiJson(res, 400, { error: 'That room action is not recognised.' });

    const { admin, profile } = await requireAuthenticatedProfile(req, CONTROL_ROLES, { requireAal2: false });
    const { data: meeting, error } = await admin
      .from('educator_zoom_meetings')
      .select('id,educator_id,learner_name,child_id,parent_email,child_email,started_at,ended_at')
      .eq('id', room)
      .maybeSingle();
    if (error) {
      console.error('[zoom/control] The lesson could not be loaded.', error);
      return sendApiJson(res, 503, { error: 'The lesson room could not be read.' });
    }
    if (!meeting) return sendApiJson(res, 404, { error: 'This lesson room was not found.' });

    const access = resolveLessonAccess({
      meeting,
      userId: profile.id,
      role: profile.role,
      email: profile.email,
      hostIds: [meeting.educator_id],
    });
    if (access !== 'host') {
      // A learner, a parent or another tutor asking to drive this room.
      return sendApiJson(res, 403, { error: 'Only the tutor of this lesson can change the room.' });
    }

    const event = buildControlEvent({
      action,
      from: cleanName(profile.name) || 'Tutor',
      payload: body.payload && typeof body.payload === 'object' ? body.payload : {},
    });
    if (!event) return sendApiJson(res, 400, { error: 'That room action is not recognised.' });

    const delivered = await broadcast(readSupabaseAdminConfig(), controlChannelName(room), event);
    return sendApiJson(res, 200, { delivered, action });
  } catch (error) {
    return sendApiFailure(res, error, '[zoom/control]');
  }
}
