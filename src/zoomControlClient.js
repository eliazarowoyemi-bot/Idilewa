/**
 * The tutor's host actions, sent where they can be checked.
 *
 * A realtime broadcast proves nothing: both people in the room hold the same
 * channel, so a child could write "permissions" and pretend it came from the
 * tutor. Anything that changes what the child may do therefore goes to
 * `POST /api/zoom/control`, which re-reads the lesson and refuses every caller
 * that is not its tutor. The server writes the event into the room, and the room
 * only trusts what came back from there.
 *
 * The call is best effort. A lesson must not stop because an endpoint is having
 * a bad afternoon: the room then falls back to its own channel and says so.
 */
export const CONTROL_ENDPOINT = '/api/zoom/control';
const CONTROL_TIMEOUT_MS = 6000;

/**
 * @returns {Promise<{ delivered: boolean, reason?: string }>}
 */
export async function sendHostControl({
  roomId,
  kind,
  payload = {},
  token = '',
  fetchImpl = globalThis.fetch,
  timeoutMs = CONTROL_TIMEOUT_MS,
  endpoint = CONTROL_ENDPOINT,
} = {}) {
  const room = String(roomId || '').trim();
  const action = String(kind || '').trim();
  if (!room || !action) return { delivered: false, reason: 'missing' };
  if (typeof fetchImpl !== 'function') return { delivered: false, reason: 'no-fetch' };

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ room, action, payload }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!response?.ok) return { delivered: false, reason: response?.status === 403 ? 'not-host' : 'http' };
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { delivered: body?.delivered !== false, reason: '' };
  } catch (error) {
    return { delivered: false, reason: error?.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
