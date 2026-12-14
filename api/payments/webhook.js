import '../../src/server/requirePaymentWebhookEnvironment.js';
import { webhookHandler } from '../../src/server/billing.js';
import { zoomWebhookHandler } from '../../src/server/zoomWebhook.js';

export const config = {
  api: { bodyParser: false },
  maxDuration: 45,
};

export default async function handler(req, res) {
  const url = String(req.url || '');
  if (url.includes('provider=zoom') || url.includes('zoom-webhook')) {
    return zoomWebhookHandler(req, res);
  }
  return webhookHandler(req, res);
}
