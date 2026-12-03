import '../../src/server/requirePaymentWebhookEnvironment.js';
import { webhookHandler } from '../../src/server/billing.js';

export const config = {
  api: { bodyParser: false },
  maxDuration: 45,
};

export default webhookHandler;
