import {
  GuardianConsentError,
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { createZoomInstantMeeting, ZoomServiceError } from './zoom.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    await requireAuthenticatedProfile(req, ['educator']);
    const meeting = await createZoomInstantMeeting();
    return sendApiJson(res, 201, { startUrl: meeting.start_url });
  } catch (error) {
    if (error instanceof ZoomServiceError) {
      error = new GuardianConsentError(503, 'Zoom could not start a meeting right now. Please try again in a moment.');
    }
    return sendApiFailure(res, error, 'educator/start-zoom');
  }
}
