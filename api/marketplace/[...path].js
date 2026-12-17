import tutorMarketplaceHandler from '../../src/server/tutorMarketplace.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

export const config = { maxDuration: 15 };

export default async function marketplaceRoute(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET'],
    scope: 'marketplace',
    limit: 60,
    windowSeconds: 60,
  });
  if (guard === undefined) return;
  if (getApiRoutePath(req, '/api/marketplace') !== 'tutors') {
    return sendApiJson(res, 404, { error: 'Marketplace endpoint not found.' });
  }
  return tutorMarketplaceHandler(req, res);
}
