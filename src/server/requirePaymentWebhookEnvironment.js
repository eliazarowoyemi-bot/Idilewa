import 'dotenv/config';

export const REQUIRED_PAYMENT_WEBHOOK_VARIABLES = Object.freeze([
  'ZOOM_ACCOUNT_ID',
  'ZOOM_CLIENT_ID',
  'ZOOM_CLIENT_SECRET',
  'BREVO_API_KEY',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
]);

// A variable passes when any of its accepted names is set.
const PAYMENT_WEBHOOK_ALIASES = Object.freeze({
  STRIPE_SECRET_KEY: ['STRIPE_SECRET_KEY', 'STRIPE_LIVE_SECRET_KEY'],
  STRIPE_WEBHOOK_SECRET: ['STRIPE_WEBHOOK_SECRET', 'STRIPE_LIVE_WEBHOOK_SECRET'],
});

function isSet(env, name) {
  const names = PAYMENT_WEBHOOK_ALIASES[name] || [name];
  return names.some((candidate) => env[candidate]?.trim());
}

export function missingPaymentWebhookVariables(env = process.env) {
  return REQUIRED_PAYMENT_WEBHOOK_VARIABLES.filter((name) => !isSet(env, name));
}

/**
 * Deliberately throws at import. Only the webhook route imports this module;
 * the quote, checkout and verify routes share a bundle with it in some hosts,
 * so this check must stay out of `api/payments/[...path].js`.
 */
export function requirePaymentWebhookEnvironment(env = process.env) {
  const missing = missingPaymentWebhookVariables(env);
  if (missing.length) {
    throw new Error(`Payment webhook startup failed: set ${missing.join(', ')} in the server environment.`);
  }
}

requirePaymentWebhookEnvironment();
