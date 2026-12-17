import tutorVerificationHandler from '../../src/server/tutorVerification.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const ACTIONS = ['status', 'upload-url', 'submit', 'fee', 'fee-confirm', 'config', 'queue', 'review'];

export const config = { maxDuration: 30 };

export default async function verificationRoute(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'verification',
    limit: 40,
    windowSeconds: 60,
    maxBodyBytes: 16 * 1024,
  });
  if (guard === undefined) return;
  const action = getApiRoutePath(req, '/api/verification');
  if (!ACTIONS.includes(action)) {
    return sendApiJson(res, 404, { error: 'Verification endpoint not found.' });
  }
  return tutorVerificationHandler(req, res, action);
}
