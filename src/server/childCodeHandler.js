import { readJsonBody, requireAuthenticatedProfile, sendApiFailure, sendApiJson } from './authenticatedRequest.js';
import { verifyChildAccessCode } from './childAccessCodes.js';
import { enforceGuardianRateLimit } from './guardianConsent.js';

const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_SECONDS = 15 * 60;

/**
 * The child is already signed in when this runs, so the answer tells the dialog
 * whether the account carries codes and whether the one it typed matches.
 */
export default async function childCodeHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }
  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['child'], { requireAal2: false });
    const body = readJsonBody(req);
    const code = typeof body?.code === 'string' ? body.code : '';
    await enforceGuardianRateLimit(admin, profile.email, 'child-code', ATTEMPT_LIMIT, ATTEMPT_WINDOW_SECONDS);
    const result = await verifyChildAccessCode(admin, {
      userId: profile.id,
      email: profile.email,
      code,
    });
    return sendApiJson(res, 200, result);
  } catch (error) {
    return sendApiFailure(res, error, 'guardian/child-code');
  }
}
