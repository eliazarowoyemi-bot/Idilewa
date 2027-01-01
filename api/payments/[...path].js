import {
  bookingOptionsHandler,
  cancelSubscriptionHandler,
  checkoutErrorHandler,
  checkoutHandler,
  configHandler,
  historyHandler,
  quoteHandler,
  verifyHandler,
} from '../../src/server/billing.js';
import { getApiRoutePath } from '../../src/server/apiRoutePath.js';
import { sendApiJson } from '../../src/server/authenticatedRequest.js';
import { guardApiRequest } from '../../src/server/requestGuard.js';

const handlers = {
  'booking-options': bookingOptionsHandler,
  config: configHandler,
  cancel: cancelSubscriptionHandler,
  checkout: checkoutHandler,
  'checkout-error': checkoutErrorHandler,
  history: historyHandler,
  quote: quoteHandler,
  verify: verifyHandler,
};

export const config = { maxDuration: 45 };

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['GET', 'POST'],
    scope: 'payments',
    limit: 60,
    windowSeconds: 60,
    maxBodyBytes: 64 * 1024,
  });
  if (guard === undefined) return;
  const routeHandler = handlers[getApiRoutePath(req, '/api/payments')];
  if (!routeHandler) return sendApiJson(res, 404, { error: 'Payment endpoint not found.' });
  return routeHandler(req, res);
}
