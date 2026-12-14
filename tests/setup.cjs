const path = require('node:path');

process.env.DOTENV_CONFIG_PATH = path.join(__dirname, '.env-not-loaded');
process.env.IDILEWA_BREVO = 'test-brevo-api-key';
delete process.env.BREVO_API_KEY;
process.env.BREVO_SENDER_EMAIL = 'no-reply@example.com';
process.env.BREVO_SENDER_NAME = 'Idilewa Test';
process.env.STRIPE_SECRET_KEY = 'sk_test_placeholder';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_placeholder';
process.env.ZOOM_ACCOUNT_ID = 'test-zoom-account-id';
process.env.ZOOM_CLIENT_ID = 'test-zoom-client-id';
process.env.ZOOM_CLIENT_SECRET = 'test-zoom-client-secret';
