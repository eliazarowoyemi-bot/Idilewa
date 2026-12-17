import '../../src/server/requirePaymentWebhookEnvironment.js';
import { webhookHandler } from '../../src/server/billing.js';
import { zoomWebhookHandler } from '../../src/server/zoomWebhook.js';

export const config = {
  api: { bodyParser: false },
  maxDuration: 45,
};

import { guardApiRequest } from '../../src/server/requestGuard.js';

export default async function handler(req, res) {
  const guard = await guardApiRequest(req, res, {
    methods: ['POST'],
    scope: 'payments-webhook',
    limit: 120,
    windowSeconds: 60,
    skipOriginCheck: true,
    skipRateLimit: true,
    maxBodyBytes: 1024 * 1024,
  });
  if (guard === undefined) return;
  const url = String(req.url || '');
  if (url.includes('provider=zoom') || url.includes('zoom-webhook')) {
    return zoomWebhookHandler(req, res);
  }
  return webhookHandler(req, res);
}
