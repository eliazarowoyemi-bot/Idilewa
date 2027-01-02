/**
 * The lesson room's own channel, so the toolbar can reach the other person in
 * the room: a raised hand, a reaction, a chat line and the tutor's permissions.
 *
 * Zoom carries the voice and the video. This channel carries the small signals
 * the embedded meeting has no API for, over the same Supabase Realtime service
 * the in-browser fallback room already uses. It is an aid, never a dependency:
 * if the service is down the room still works, and the panels say so.
 */
import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import { createPeerId, roomChannelName } from './liveRoomSignaling.js';
import { cleanName, roomEvent } from './zoomControlDock.js';

const SUBSCRIBE_TIMEOUT_MS = 12000;

function rosterFrom(state) {
  const rows = [];
  if (!state || typeof state !== 'object') return rows;
  for (const [id, metas] of Object.entries(state)) {
    const meta = Array.isArray(metas) ? metas[0] : metas;
    const name = cleanName(meta?.name);
    if (!name) continue;
    rows.push({ id, name, role: meta?.role === 'host' || meta?.observer === true ? (meta.observer === true ? 'observer' : 'host') : 'learner' });
  }
  return rows;
}

/**
 * Opens one channel for one room. `onEvent` receives a normalised event,
 * `onRoster` the people present, and `onStatus` the connection state so the chat
 * panel can say when it is offline instead of silently swallowing a message.
 */
export function openRoomChannel({
  roomId,
  name = '',
  role = 'learner',
  onEvent = () => {},
  onRoster = () => {},
  onStatus = () => {},
} = {}) {
  const channelName = roomChannelName(roomId);
  const id = createPeerId();
  const identity = { id, name: cleanName(name), role };
  const offline = {
    id,
    online: false,
    send: () => false,
    track: () => {},
    close: () => {},
    ready: Promise.resolve(false),
  };
  if (!channelName || !isSupabaseConfigured || !supabase) return offline;

  let channel = null;
  try {
    channel = supabase.channel(channelName, {
      config: { presence: { key: id }, broadcast: { self: false } },
    });
  } catch {
    return offline;
  }
  if (!channel) return offline;

  const ready = new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      onStatus(value ? 'online' : 'offline');
    };
    const timer = setTimeout(() => finish(false), SUBSCRIBE_TIMEOUT_MS);
    channel.on('presence', { event: 'sync' }, () => {
      onRoster(rosterFrom(channel.presenceState()));
    });
    channel.on('broadcast', { event: 'room' }, ({ payload } = {}) => {
      const event = roomEvent(payload?.kind, payload || {});
      if (event) onEvent(event);
    });
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        finish(true);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timer);
        finish(false);
      }
    });
  });

  return {
    id,
    online: true,
    identity,
    ready,
    send(kind, payload = {}) {
      const event = roomEvent(kind, { ...payload, from: identity.name });
      if (!event) return false;
      try {
        void channel.send({ type: 'broadcast', event: 'room', payload: event });
        return true;
      } catch {
        return false;
      }
    },
    track(patch = {}) {
      const meta = { name: identity.name, role: identity.role, ...patch };
      if (typeof meta.name === 'string') identity.name = cleanName(meta.name);
      try {
        void channel.track(meta);
      } catch {
        /* presence is a courtesy; the room does not depend on it */
      }
    },
    close() {
      try {
        void supabase.removeChannel(channel);
      } catch {
        /* the page is going away */
      }
    },
  };
}
