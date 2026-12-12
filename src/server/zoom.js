import { toZoomLocalStartTime, ZOOM_TIME_ZONE } from './zoomScheduling.js';

const ZOOM_TOKEN_URL = 'https://zoom.us/oauth/token';
const ZOOM_MEETINGS_URL = 'https://api.zoom.us/v2/users/me/meetings';
const REQUEST_TIMEOUT_MS = 8_000;
const TOKEN_REFRESH_MARGIN_SECONDS = 60;

let cachedAccessToken;
let tokenExpiresAt = 0;
let tokenRequest;

export class ZoomServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'ZoomServiceError';
    this.statusCode = statusCode;
  }
}

function getZoomCredentials() {
  const accountId = process.env.ZOOM_ACCOUNT_ID?.trim();
  const clientId = process.env.ZOOM_CLIENT_ID?.trim();
  const clientSecret = process.env.ZOOM_CLIENT_SECRET?.trim();
  if (!accountId || !clientId || !clientSecret) {
    throw new ZoomServiceError('Zoom Server-to-Server OAuth is not configured.');
  }
  return { accountId, clientId, clientSecret };
}

async function readJsonResponse(response, operation) {
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ZoomServiceError(`Zoom ${operation} returned an invalid response.`, response.status);
  }
  if (!response.ok) {
    throw new ZoomServiceError(`Zoom ${operation} failed.`, response.status);
  }
  return payload;
}

export async function getZoomAccessToken() {
  if (cachedAccessToken && Date.now() < tokenExpiresAt) return cachedAccessToken;
  if (tokenRequest) return tokenRequest;

  tokenRequest = (async () => {
    const { accountId, clientId, clientSecret } = getZoomCredentials();
    const url = new URL(ZOOM_TOKEN_URL);
    url.search = new URLSearchParams({
      grant_type: 'account_credentials',
      account_id: accountId,
    }).toString();

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ZoomServiceError('Zoom OAuth could not be reached.');
    }

    const payload = await readJsonResponse(response, 'OAuth token request');
    const expiresIn = Number(payload.expires_in);
    if (typeof payload.access_token !== 'string'
      || !payload.access_token
      || !Number.isFinite(expiresIn)
      || expiresIn <= 0) {
      throw new ZoomServiceError('Zoom OAuth returned incomplete token data.');
    }

    cachedAccessToken = payload.access_token;
    tokenExpiresAt = Date.now() + Math.max(1, expiresIn - TOKEN_REFRESH_MARGIN_SECONDS) * 1_000;
    return cachedAccessToken;
  })();

  try {
    return await tokenRequest;
  } finally {
    tokenRequest = undefined;
  }
}

function requireZoomUrl(value, field) {
  if (typeof value !== 'string') throw new ZoomServiceError(`Zoom did not return a meeting ${field}.`);
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ZoomServiceError(`Zoom did not return a valid meeting ${field}.`);
  }
  if (url.protocol !== 'https:' || !/(^|\.)zoom\.(?:us|com)$/i.test(url.hostname)) {
    throw new ZoomServiceError(`Zoom did not return a secure meeting ${field}.`);
  }
  return url.href;
}

async function createZoomMeetingRequest({
  meetingType,
  startAt,
  durationMinutes = 60,
  topic,
}) {
  if (meetingType !== 1 && meetingType !== 2) {
    throw new TypeError('Zoom meeting type must be instant or scheduled.');
  }
  if (meetingType === 2 && (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 60)) {
    throw new TypeError('Zoom meeting duration must be between 15 and 60 minutes.');
  }
  if (typeof topic !== 'string' || !topic.trim() || topic.length > 200) {
    throw new TypeError('A valid Zoom meeting topic is required.');
  }

  const accessToken = await getZoomAccessToken();
  const meetingBody = {
    topic: topic.trim(),
    type: meetingType,
    settings: {
      join_before_host: false,
      waiting_room: true,
      mute_upon_entry: true,
      auto_recording: 'none',
    },
  };
  if (meetingType === 2) {
    Object.assign(meetingBody, {
      start_time: toZoomLocalStartTime(startAt),
      duration: durationMinutes,
      timezone: ZOOM_TIME_ZONE,
    });
  }

  let response;
  try {
    response = await fetch(ZOOM_MEETINGS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(meetingBody),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ZoomServiceError('Zoom meeting creation could not be reached.');
  }

  const meeting = await readJsonResponse(response, 'meeting creation');
  if (meeting.id === undefined || meeting.id === null
    || typeof meeting.password !== 'string' || !meeting.password) {
    throw new ZoomServiceError('Zoom returned incomplete meeting details.');
  }

  return {
    id: String(meeting.id),
    join_url: requireZoomUrl(meeting.join_url, 'join link'),
    start_url: requireZoomUrl(meeting.start_url, 'host link'),
    password: meeting.password,
  };
}

export function createZoomMeeting({
  startAt,
  durationMinutes = 60,
  topic = 'Idilewa Learning Session',
}) {
  return createZoomMeetingRequest({
    meetingType: 2,
    startAt,
    durationMinutes,
    topic,
  });
}

export function createZoomInstantMeeting({ topic = 'Idilewa Tutor Lesson' } = {}) {
  return createZoomMeetingRequest({
    meetingType: 1,
    topic,
  });
}
