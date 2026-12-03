export const ZOOM_TIME_ZONE = 'Africa/Lagos';
export const ZOOM_SESSION_DURATION_MINUTES = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const BOOKING_HORIZON_DAYS = 60;
const localSlotFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZOOM_TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function getLocalSlotParts(instant) {
  return Object.fromEntries(
    localSlotFormatter.formatToParts(instant)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
}

function isTutorSlot(instant) {
  const { weekday, hour, minute } = getLocalSlotParts(instant);
  if (minute !== '00') return false;
  const hourNumber = Number(hour);
  if (weekday === 'Sat' || weekday === 'Sun') return hourNumber >= 9 && hourNumber <= 19;
  return hourNumber >= 14 && hourNumber <= 19;
}

export function getAvailableTutorSlots({ now = new Date(), unavailable = [] } = {}) {
  const nowMs = new Date(now).getTime();
  if (!Number.isFinite(nowMs)) throw new TypeError('A valid current time is required.');

  const firstSlot = Math.ceil((nowMs + DAY_MS) / HOUR_MS) * HOUR_MS;
  const lastSlot = nowMs + BOOKING_HORIZON_DAYS * DAY_MS;
  const unavailableSlots = new Set(unavailable.map((slot) => new Date(slot).toISOString()));
  const slots = [];

  for (let timestamp = firstSlot; timestamp <= lastSlot; timestamp += HOUR_MS) {
    const instant = new Date(timestamp);
    if (!isTutorSlot(instant)) continue;
    const startAt = instant.toISOString();
    if (!unavailableSlots.has(startAt)) slots.push(startAt);
  }

  return slots;
}

export function validateTutorSlotStartAt(value, { now = new Date() } = {}) {
  if (typeof value !== 'string') throw new TypeError('Choose an available session time.');
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new TypeError('Choose an available session time.');

  const startAt = new Date(timestamp).toISOString();
  if (startAt !== value || !getAvailableTutorSlots({ now }).includes(startAt)) {
    throw new TypeError('That session time is unavailable. Choose another available slot.');
  }

  return startAt;
}

export function toZoomLocalStartTime(startAt) {
  const instant = new Date(startAt);
  if (!Number.isFinite(instant.getTime())) throw new TypeError('A valid session start time is required.');

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZOOM_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(instant)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

export function formatTutorSessionTime(startAt) {
  return new Date(startAt).toLocaleString('en-NG', {
    timeZone: ZOOM_TIME_ZONE,
    dateStyle: 'full',
    timeStyle: 'short',
  });
}
