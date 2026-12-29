import { EVENT_TYPES } from './constants.js';

const EVENT_TYPE_SET = new Set(EVENT_TYPES);

export function isKnownEventType(value) {
  return typeof value === 'string' && EVENT_TYPE_SET.has(value);
}

export function normalizeActivityEvent(input = {}) {
  const eventType = typeof input.eventType === 'string' ? input.eventType.trim() : '';
  if (!isKnownEventType(eventType)) {
    throw Object.assign(new Error('Unknown activity event type.'), { statusCode: 400 });
  }
  const metadata = input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
    ? input.metadata
    : {};
  return {
    actor_id: typeof input.actorId === 'string' && input.actorId ? input.actorId : null,
    actor_role: typeof input.actorRole === 'string' ? input.actorRole.slice(0, 40) : null,
    event_type: eventType,
    entity_type: typeof input.entityType === 'string' ? input.entityType.slice(0, 80) : null,
    entity_id: input.entityId === undefined || input.entityId === null ? null : String(input.entityId).slice(0, 160),
    session_id: typeof input.sessionId === 'string' ? input.sessionId.slice(0, 160) : null,
    route: typeof input.route === 'string' ? input.route.slice(0, 400) : null,
    source: typeof input.source === 'string' ? input.source.slice(0, 40) : 'app',
    metadata,
  };
}
