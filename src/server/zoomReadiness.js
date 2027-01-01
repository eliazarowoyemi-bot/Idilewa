import { sendApiJson } from './authenticatedRequest.js';
import { observerLinkConfigured } from './zoomObserver.js';
import { sdkKeyReusesServerClientId } from './safeguardingMonitor.js';
import { isZoomSdkConfigured, zoomAutoRecording, zoomSdkVersion } from './zoomSdk.js';

function hasServerOAuth(env) {
  return Boolean(env?.ZOOM_ACCOUNT_ID?.trim() && env?.ZOOM_CLIENT_ID?.trim() && env?.ZOOM_CLIENT_SECRET?.trim());
}

/**
 * What this deployment can do with Zoom, in booleans. It exists because an
 * empty lesson list looks identical whether the team has no lessons or the
 * build has no credentials, and because a person can check it from a terminal
 * without signing in. It never answers with a key, a secret or a room.
 */
export function zoomReadiness(env = process.env) {
  const meetingRoom = isZoomSdkConfigured(env);
  return {
    // Creates meetings through the Zoom API.
    meetingApi: hasServerOAuth(env),
    // Shows a meeting inside idilewa.com. This is the one the room needs.
    meetingRoom,
    // Signs the safeguarding watch links.
    watchLinks: observerLinkConfigured(env),
    // True when ZOOM_MEETING_SDK_KEY holds the OAuth client id, which Zoom will refuse.
    sdkKeyIsOAuthClientId: sdkKeyReusesServerClientId(env),
    cloudRecording: zoomAutoRecording(env) === 'cloud',
    webhookSigning: Boolean(env?.ZOOM_WEBHOOK_SECRET_KEY?.trim() || env?.ZOOM_WEBHOOK_SECRET_TOKEN?.trim()),
    sdkVersion: zoomSdkVersion(env),
  };
}

export default function zoomReadinessHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }
  return sendApiJson(res, 200, zoomReadiness());
}
