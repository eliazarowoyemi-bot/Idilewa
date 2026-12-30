import {
  readJsonBody,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import {
  isClientEventAllowed,
  isActivityEventType,
  pickClientMetadata,
  recordActivityEvent,
} from './activityEvents.js';

const MAX_EVENT_BODY_BYTES = 8 * 1024;

/**
 * A narrow client beacon for the events the browser owns: sign-in/out and
 * lesson progress. Dashboard views, Zoom changes and payments are recorded by
 * the server handler that already proved the action happened.
 */
export default async function activityHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    const eventType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
    if (!isActivityEventType(eventType)) {
      return sendApiJson(res, 400, { error: 'That activity event is not accepted from the app.' });
    }
    const { admin, user, profile } = await requireAuthenticatedProfile(
      req,
      ['child', 'adult', 'parent', 'educator', 'tutor'],
    );
    if (!isClientEventAllowed(eventType, profile.role)) {
      return sendApiJson(res, 400, { error: 'That activity event is not accepted from the app.' });
    }
    if (body.actorRole && body.actorRole !== profile.role) {
      return sendApiJson(res, 403, { error: 'The activity role does not match the signed-in account.' });
    }
    const metadata = pickClientMetadata(body.metadata);
    if (JSON.stringify(metadata).length > MAX_EVENT_BODY_BYTES) {
      return sendApiJson(res, 413, { error: 'That activity payload is too large.' });
    }
    const route = typeof body.route === 'string'
      ? body.route.split('?')[0].slice(0, 300)
      : '';
    const recorded = await recordActivityEvent(admin, {
      actorId: user.id,
      actorRole: profile.role,
      eventType,
      entityType: body.entityType ? String(body.entityType).slice(0, 80) : null,
      entityId: body.entityId ? String(body.entityId).slice(0, 160) : null,
      route: route || null,
      source: 'app',
      metadata: { ...metadata, role: profile.role },
      ...(body.dedupeKey ? { dedupeKey: body.dedupeKey } : {}),
    }, req);
    return sendApiJson(res, 202, { recorded });
  } catch (error) {
    return sendApiFailure(res, error, 'activity');
  }
}
