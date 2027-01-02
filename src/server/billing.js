import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { getCurrency, getPlanQuote } from '../billingCatalog.js';
import {
  createGuardianAdmin,
  escapeEmailHtml,
  getProductionOrigin,
  GuardianConsentError,
  normalizeEmail,
  readJsonBody,
  sendGuardianEmail,
} from './guardianConsent.js';
import {
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { createZoomMeeting } from './zoom.js';
import { recordActivityEvent } from './activityEvents.js';
import {
  formatTutorSessionTime,
  getAvailableTutorSlots,
  validateTutorSlotStartAt,
  ZOOM_SESSION_DURATION_MINUTES,
  ZOOM_TIME_ZONE,
} from './zoomScheduling.js';

const STRIPE_SECRET_KEY_PATTERN = /^(sk|rk)_(test|live)_[A-Za-z0-9_]+$/;
const STRIPE_PUBLISHABLE_KEY_PATTERN = /^pk_(test|live)_[A-Za-z0-9]+$/;
const STRIPE_SESSION_ID_PATTERN = /^cs_(test_|live_)?[A-Za-z0-9]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ASYNC_PAYMENT_RESERVATION_MS = 7 * 24 * 60 * 60 * 1_000;

/**
 * The secret key names used across Vercel projects. The live key is often saved
 * as STRIPE_LIVE_SECRET_KEY or STRIPE_SECRET_KEY_LIVE.
 */
const STRIPE_SECRET_KEY_NAMES = [
  'STRIPE_SECRET_KEY',
  'STRIPE_LIVE_SECRET_KEY',
  'STRIPE_SECRET_KEY_LIVE',
  'STRIPE_LIVE_SECRET',
  'STRIPE_SECRET',
];

function cleanStripeKeyValue(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/^[\uFEFF]+/u, '')
    .trim()
    .replace(/^["'`]+|["'`;]+$/g, '')
    .trim();
}

/**
 * Accepts a standard or restricted Stripe secret key. Values pasted into Vercel
 * sometimes carry quotes, a BOM, spaces or a trailing newline; clean those first.
 */
export function normalizeStripeSecretKey(value) {
  const cleaned = cleanStripeKeyValue(value);
  return STRIPE_SECRET_KEY_PATTERN.test(cleaned) ? cleaned : '';
}

export function readStripeSecretKey(env = process.env) {
  for (const name of STRIPE_SECRET_KEY_NAMES) {
    const key = normalizeStripeSecretKey(env[name]);
    if (key) return key;
  }
  return '';
}

/**
 * Reports why checkout cannot reach Stripe without exposing key values.
 * Only the variable name and the kind of value present are returned.
 */
export function stripeSecretKeyStatus(env = process.env) {
  let problem = { status: 'missing', variable: null };
  for (const name of STRIPE_SECRET_KEY_NAMES) {
    const raw = cleanStripeKeyValue(env[name]);
    if (!raw) continue;
    if (normalizeStripeSecretKey(raw)) return { status: 'ready', variable: name };
    if (problem.status !== 'missing') continue;
    if (raw.startsWith('pk_')) problem = { status: 'publishable-key-in-secret-variable', variable: name };
    else if (raw.startsWith('whsec_')) problem = { status: 'webhook-secret-in-secret-variable', variable: name };
    else problem = { status: 'invalid-format', variable: name };
  }
  return problem;
}

export function createStripeClient() {
  const secretKey = readStripeSecretKey();
  if (!secretKey) {
    const { status, variable } = stripeSecretKeyStatus();
    console.error(`[payments/checkout] Stripe secret key is not usable: ${status}${variable ? ` (${variable})` : ''}.`);
    throw new GuardianConsentError(503, 'Secure checkout is not configured. Please try again later.');
  }
  return new Stripe(secretKey, { timeout: 10_000, maxNetworkRetries: 1 });
}

export function validatePaidPlan(planId, billingPeriod, currency = 'USD') {
  const quote = getPlanQuote(planId, billingPeriod, currency);
  if (!quote || planId === 'free' || quote.amountMinorUnits <= 0) {
    throw new GuardianConsentError(400, 'Choose a valid paid plan, billing cycle and currency.');
  }
  return quote;
}

/**
 * The publishable key is public. It is read at run time so checkout works even
 * when the key is saved in Vercel after the build (for example as
 * STRIPE_PUBLISHABLE_KEY instead of VITE_STRIPE_PUBLISHABLE_KEY).
 */
export function normalizeStripePublishableKey(value) {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().replace(/^["'`]+|["'`;]+$/g, '').trim();
  return STRIPE_PUBLISHABLE_KEY_PATTERN.test(cleaned) ? cleaned : '';
}

export function readStripePublishableKey(env = process.env) {
  for (const name of [
    'STRIPE_PUBLISHABLE_KEY',
    'VITE_STRIPE_PUBLISHABLE_KEY',
    'VITE_STRIPE_PUBLISHABLE',
    'STRIPE_LIVE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
  ]) {
    const key = normalizeStripePublishableKey(env[name]);
    if (key) return key;
  }
  return '';
}

function cleanPublicText(value, maxLength = 240) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return cleaned.length <= maxLength ? cleaned : cleaned.slice(0, maxLength).trim();
}

/**
 * Public bank-transfer details shown on the payment page. These are business
 * account details, never secrets; they are read at run time so an operator can
 * set them in Vercel without rebuilding. The panel only becomes available when
 * the bank name, account name and account number are all present.
 */
export function readBankTransferConfig(env = process.env) {
  const bankName = cleanPublicText(env.IDILEWA_BANK_NAME, 100);
  const accountName = cleanPublicText(env.IDILEWA_BANK_ACCOUNT_NAME, 120);
  const accountNumber = cleanPublicText(env.IDILEWA_BANK_ACCOUNT_NUMBER, 60);
  const sortCode = cleanPublicText(env.IDILEWA_BANK_SORT_CODE, 30);
  const routingNumber = cleanPublicText(env.IDILEWA_BANK_ROUTING_NUMBER, 30);
  const iban = cleanPublicText(env.IDILEWA_BANK_IBAN, 60);
  const swift = cleanPublicText(env.IDILEWA_BANK_SWIFT, 30);
  const instructions = cleanPublicText(env.IDILEWA_BANK_INSTRUCTIONS, 400);
  const configuredCurrency = cleanPublicText(env.IDILEWA_BANK_CURRENCY, 3).toUpperCase();
  const bankCurrency = getCurrency(configuredCurrency) ? configuredCurrency : '';
  const configuredSupport = cleanPublicText(env.SUPPORT_EMAIL, 254).toLowerCase();
  const supportEmail = EMAIL_PATTERN.test(configuredSupport) ? configuredSupport : 'idilewa2026@gmail.com';
  return {
    available: Boolean(bankName && accountName && accountNumber),
    bankName,
    accountName,
    accountNumber,
    sortCode,
    routingNumber,
    iban,
    swift,
    bankCurrency,
    instructions,
    supportEmail,
  };
}

function redactStripeSecrets(value) {
  return String(value || '').replace(/(sk|rk)_(live|test)_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/whsec_[A-Za-z0-9_]+/g, '[redacted]');
}

function stripeErrorLog(error) {
  return {
    name: error?.name,
    type: error?.type,
    code: error?.code,
    statusCode: error?.statusCode,
    requestId: error?.requestId,
    message: redactStripeSecrets(error?.message).slice(0, 500),
  };
}

export function describeCheckoutStripeError(error) {
  if (!error || typeof error !== 'object' || !String(error.type || '').startsWith('Stripe')) return null;
  const message = String(error.message || '');
  const failure = (statusCode, publicMessage) => {
    const result = new GuardianConsentError(statusCode, publicMessage);
    result.stripeCode = [error.code, error.type].filter(Boolean).join(':').slice(0, 80);
    return result;
  };
  if (error.statusCode === 401 || error.type === 'StripeAuthenticationError') {
    return failure(503, 'Stripe did not accept the live secret key. Check that the Stripe key in Vercel is the live secret key for this Stripe account.');
  }
  if (error.statusCode === 403 || error.type === 'StripePermissionError') {
    return failure(503, 'The Stripe key does not have permission to start checkout. Use the live secret key, or allow Checkout Sessions and Customers access.');
  }
  if (error.code === 'testmode_charges_only'
    || error.code === 'account_inactive'
    || /live charges|test charges|activate your account|account.*(disabled|review|inactive|not.*active)|charges_enabled|not.*activated/i.test(message)) {
    return failure(503, 'Stripe has not activated live payments for this account yet. Finish Stripe account activation in your Stripe Dashboard, then try again.');
  }
  if (/\blink\b/i.test(message) && /\bcard\b/i.test(message)) {
    return failure(503, 'Stripe Link needs card payments enabled. Enable Link in your Stripe payment method settings, then try again.');
  }
  if (error.type === 'StripeRateLimitError') {
    return failure(503, 'Stripe is busy right now. Wait a moment and try again.');
  }
  return failure(502, 'Stripe could not prepare the payment form. Please try again.');
}

function requirementNames(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string').slice(0, 20) : [];
}

export function summarizeStripeAccount(account = {}) {
  const requirements = account.requirements || {};
  return {
    stripeAccountId: typeof account.id === 'string' ? account.id : null,
    stripeAccountCountry: typeof account.country === 'string' ? account.country : null,
    stripeAccountType: typeof account.type === 'string' ? account.type : null,
    stripeChargesEnabled: Boolean(account.charges_enabled),
    stripePayoutsEnabled: Boolean(account.payouts_enabled),
    stripeDetailsSubmitted: Boolean(account.details_submitted),
    stripeAccountStatus: account.charges_enabled ? 'ready' : 'account-not-active',
    stripeDisabledReason: typeof requirements.disabled_reason === 'string' ? requirements.disabled_reason : null,
    stripeRequirementsDue: requirementNames(requirements.currently_due),
    stripeRequirementsPastDue: requirementNames(requirements.past_due),
    stripeRequirementsPending: requirementNames(requirements.pending_verification),
  };
}

async function stripeAccountDiagnostic(secretKey) {
  if (secretKey.status !== 'ready') return { stripeAccountStatus: 'secret-key-not-usable' };
  try {
    const stripe = createStripeClient();
    const account = await stripe.accounts.retrieve();
    const live = readStripeSecretKey().startsWith('sk_live_') || readStripeSecretKey().startsWith('rk_live_');
    return { stripeKeyMode: live ? 'live' : 'test', ...summarizeStripeAccount(account) };
  } catch (error) {
    console.error('[payments/config] Stripe account check failed.', stripeErrorLog(error));
    if (error?.statusCode === 401 || error?.type === 'StripeAuthenticationError') {
      return { stripeAccountStatus: 'key-rejected', stripeChargesEnabled: false };
    }
    if (error?.statusCode === 403 || error?.type === 'StripePermissionError') {
      return { stripeAccountStatus: 'key-permission-limited', stripeChargesEnabled: null };
    }
    return { stripeAccountStatus: 'unreachable', stripeChargesEnabled: null };
  }
}

export async function configHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }
  const publishableKey = readStripePublishableKey();
  const secretKey = stripeSecretKeyStatus();
  const body = {
    publishableKey: publishableKey || null,
    checkoutReady: secretKey.status === 'ready',
    secretKeyStatus: secretKey.status,
    secretKeyVariable: secretKey.variable,
    bankTransfer: readBankTransferConfig(),
  };
  const diagnostic = readQuery(req, 'diagnose') === '1';
  if (diagnostic) {
    Object.assign(body, await stripeAccountDiagnostic(secretKey));
  }
  return sendApiJson(res, 200, body, {
    cacheControl: diagnostic
      ? 'no-store'
      : 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
  });
}

export function validateCheckoutContact(input = {}, profile = {}) {
  const name = typeof input.customerName === 'string' ? input.customerName.trim() : profile.name?.trim();
  const email = normalizeEmail(typeof input.customerEmail === 'string' ? input.customerEmail : profile.email);
  const phoneInput = typeof input.customerPhone === 'string' ? input.customerPhone.trim() : '';
  const phone = phoneInput || (typeof profile.phone === 'string' ? profile.phone.trim() : '');
  const phoneDigits = phone.replace(/\D/g, '');

  if (typeof name !== 'string' || name.length < 1 || name.length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new GuardianConsentError(400, 'Enter a valid cardholder name.');
  }
  if (typeof email !== 'string' || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new GuardianConsentError(400, 'Enter a valid email address for your receipt.');
  }
  // Phone is optional so a parent can pay right after signing up.
  if (phone && (!/^[+0-9() .-]{7,25}$/u.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15)) {
    throw new GuardianConsentError(400, 'Enter a valid phone number, including its country code.');
  }
  return { name, email, phone };
}

function paymentAttemptAmount(attempt) {
  const amount = Number(attempt.amount_minor_units ?? attempt.amount_kobo);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function paymentAttemptCurrency(attempt) {
  return typeof attempt.currency === 'string' ? attempt.currency.toLowerCase() : 'ngn';
}

/**
 * Stripe reports `no_payment_required` when a discount covers the first invoice.
 * Treating it as unpaid would leave a parent who owes nothing stuck on a wait.
 */
export function sessionIsSettled(session) {
  return session?.payment_status === 'paid' || session?.payment_status === 'no_payment_required';
}

function verifyStripeSession(session, attempt, { requirePaid = true } = {}) {
  const currency = paymentAttemptCurrency(attempt);
  const amountMinorUnits = paymentAttemptAmount(attempt);
  const metadataAmount = session?.metadata?.amount_minor_units
    ?? (currency === 'ngn' ? session?.metadata?.amount_kobo : undefined);
  // A caller that only wants to learn whether the payment is still moving passes
  // requirePaid: false, which also accepts an unpaid session. Every owner, plan,
  // amount and currency check below still applies.
  const acceptedStatus = requirePaid
    ? sessionIsSettled(session)
    : sessionIsSettled(session) || session?.payment_status === 'unpaid';
  if (!session || session.mode !== 'subscription'
    || session.status !== 'complete'
    || !acceptedStatus
    || session.currency?.toLowerCase() !== currency
    || amountMinorUnits === null
    || session.amount_total !== amountMinorUnits
    || session.id !== attempt.stripe_checkout_session_id
    || session.metadata?.payment_attempt_id !== attempt.id
    || session.metadata?.parent_user_id !== attempt.parent_user_id
    || session.metadata?.plan_id !== attempt.plan
    || session.metadata?.billing_period !== attempt.billing_period
    || metadataAmount !== String(amountMinorUnits)
    || (attempt.zoom_session_id && session.metadata?.zoom_session_id !== attempt.zoom_session_id)) {
    throw new GuardianConsentError(409, 'Stripe has not confirmed the expected payment. Your subscription is not active.');
  }
  // Stripe attaches the subscription a beat after the payment clears, so a session
  // that is complete and paid but not yet linked is a wait, not a refusal. Every
  // owner, plan, amount and currency mismatch above is still refused outright.
  const subscriptionId = typeof session.subscription === 'string'
    ? session.subscription
    : session.subscription?.id;
  return typeof subscriptionId === 'string' && subscriptionId ? subscriptionId : null;
}

/** The verified subscription id, or null while Stripe has not attached it yet. */
export function verifyCompletedStripeSession(session, attempt) {
  return verifyStripeSession(session, attempt);
}

function readQuery(req, key) {
  if (typeof req.query?.[key] === 'string') return req.query[key];
  return new URL(req.url || '/', 'https://idilewa.local').searchParams.get(key) || '';
}

export function getCheckoutOrigin(req) {
  const requestOrigin = req.headers?.origin;
  const isDevelopment = process.env.NODE_ENV !== 'production'
    || process.env.VERCEL_ENV === 'development';
  if (isDevelopment && typeof requestOrigin === 'string') {
    try {
      const origin = new URL(requestOrigin);
      if (origin.protocol === 'http:'
        && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)
        && !origin.username
        && !origin.password) {
        return origin.origin;
      }
    } catch {
      // Fall back to the configured production origin.
    }
  }
  return getProductionOrigin();
}

async function findOpenAttempt(admin, parentUserId) {
  const { data, error } = await admin.from('payments')
    .select('id,parent_user_id,plan,billing_period,amount_minor_units,currency,status,stripe_checkout_session_id,stripe_subscription_id,receipt_status')
    .eq('parent_user_id', parentUserId)
    .in('status', ['creating', 'pending'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new GuardianConsentError(503, 'Your existing checkout could not be checked.');
  return data;
}

async function findVerifiedLearners(admin, parentProfile) {
  const parentEmail = normalizeEmail(parentProfile.email);
  const { data: guardianRequests, error: requestError } = await admin.from('guardian_access_requests')
    .select('id,claimed_by,child_email,learner_alias')
    .eq('parent_email', parentEmail)
    .eq('status', 'used')
    .not('claimed_by', 'is', null)
    .limit(100);
  if (requestError) throw new GuardianConsentError(503, 'Linked learners could not be loaded.');

  const childIds = [...new Set((guardianRequests || []).map((request) => request.claimed_by).filter(Boolean))];
  if (!childIds.length) return [];

  const { data: profiles, error: profileError } = await admin.from('profiles')
    .select('id,name,email,parent_consent_request_id')
    .in('id', childIds)
    .eq('role', 'child');
  if (profileError) throw new GuardianConsentError(503, 'Linked learner profiles could not be loaded.');

  const requestsByChild = new Map(
    guardianRequests.map((request) => [request.claimed_by, request]),
  );
  return (profiles || []).flatMap((learner) => {
    const guardian = requestsByChild.get(learner.id);
    if (!guardian
      || learner.parent_consent_request_id !== guardian.id
      || !learner.email
      || learner.email.toLowerCase() !== guardian.child_email?.toLowerCase()) {
      return [];
    }
    return [{
      id: learner.id,
      email: learner.email,
      name: guardian.learner_alias || learner.name || 'Learner',
    }];
  });
}

export async function bookingOptionsHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    const now = new Date();
    const { data: bookings, error } = await admin.from('zoom_sessions')
      .select('start_at,status,reservation_expires_at')
      .gte('start_at', now.toISOString())
      .lte('start_at', new Date(now.getTime() + 60 * 24 * 60 * 60 * 1_000).toISOString())
      .in('status', ['pending', 'creating', 'confirmed']);
    if (error) throw new GuardianConsentError(503, 'Available tutor times could not be loaded.');

    const unavailable = (bookings || [])
      .filter((booking) => booking.status !== 'pending'
        || new Date(booking.reservation_expires_at).getTime() > now.getTime())
      .map((booking) => booking.start_at);
    const learners = await findVerifiedLearners(admin, profile);
    return sendApiJson(res, 200, {
      timezone: ZOOM_TIME_ZONE,
      durationMinutes: ZOOM_SESSION_DURATION_MINUTES,
      displayTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'your local time zone',
      learners: learners.map(({ id, name }) => ({ id, name })),
      slots: getAvailableTutorSlots({ now, unavailable }),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'payments/booking-options');
  }
}

const PAYMENT_METHOD_TYPES = {
  // Card and Link share the same embedded Elements form. Allowing both on the
  // card session lets the page switch tabs without creating another session.
  card: ['card', 'link'],
  // Stripe requires card in the list whenever Link is allowed.
  link: ['card', 'link'],
  bank: ['us_bank_account'],
  other: ['card', 'us_bank_account', 'link'],
};

/**
 * The payment page sends the method the parent picked. Unknown values fall back
 * to the full Stripe list, which keeps every method available.
 */
export function readCheckoutPaymentMethod(value) {
  return typeof value === 'string' && Object.hasOwn(PAYMENT_METHOD_TYPES, value) ? value : 'other';
}

export function buildStripeCheckoutSessionParams({ attempt, quote, origin, stripeCustomerId, expiresAt, paymentMethod = 'other' }) {
  if (typeof stripeCustomerId !== 'string' || !stripeCustomerId.startsWith('cus_')) {
    throw new GuardianConsentError(503, 'Stripe could not prepare customer details for checkout.');
  }
  const method = readCheckoutPaymentMethod(paymentMethod);
  const metadata = {
    payment_attempt_id: attempt.id,
    parent_user_id: attempt.parent_user_id,
    plan_id: quote.planId,
    billing_period: quote.billingPeriod,
    amount_minor_units: String(quote.chargeAmountMinorUnits),
    display_currency: quote.currency,
    display_amount_minor_units: String(quote.amountMinorUnits),
    ...(attempt.zoom_session_id ? { zoom_session_id: attempt.zoom_session_id } : {}),
    payment_method: method,
  };
  return {
    ui_mode: 'elements',
    mode: 'subscription',
    allowed_payment_method_types: PAYMENT_METHOD_TYPES[method],
    // This Stripe account has Managed Payments enabled by default. Stripe rejects
    // allowed_payment_method_types when that merchant-of-record mode is on, so
    // disable it and keep the payment-method filter the page asks for.
    managed_payments: { enabled: false },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: quote.chargeCurrency.toLowerCase(),
        unit_amount: quote.chargeAmountMinorUnits,
        recurring: { interval: quote.billingPeriod === 'yearly' ? 'year' : 'month' },
        product_data: { name: quote.planName },
      },
    }],
    customer: stripeCustomerId,
    // The page collects the buyer's contact details itself and has no address
    // field of its own, so the element must decide when an address is needed.
    // A hard requirement it does not render leaves the form unconfirmable.
    billing_address_collection: 'auto',
    client_reference_id: attempt.parent_user_id,
    metadata,
    subscription_data: { metadata },
    allow_promotion_codes: false,
    expires_at: expiresAt,
    return_url: `${origin}/payment.html?plan=${quote.planId}&billing=${quote.billingPeriod}&currency=${quote.currency}&checkout=success&session_id={CHECKOUT_SESSION_ID}`,
  };
}

async function createStripeCheckout(stripe, attempt, quote, origin, contact, paymentMethod) {
  const expiresAt = Math.floor(Date.now() / 1_000) + 40 * 60;
  const customer = await stripe.customers.create({
    name: contact.name,
    email: contact.email,
    ...(contact.phone ? { phone: contact.phone } : {}),
    metadata: { parent_user_id: attempt.parent_user_id },
  }, { idempotencyKey: `idilewa-customer-${attempt.id}-contact-v1` });
  if (!customer?.id) {
    throw new GuardianConsentError(502, 'Stripe did not return a customer record for checkout.');
  }
  const session = await stripe.checkout.sessions.create(
    buildStripeCheckoutSessionParams({ attempt, quote, origin, stripeCustomerId: customer.id, expiresAt, paymentMethod }),
    { idempotencyKey: `idilewa-checkout-${attempt.id}-elements-${readCheckoutPaymentMethod(paymentMethod)}-v1` },
  );

  if (!session.id || !session.client_secret) {
    throw new GuardianConsentError(502, 'Stripe did not return a secure embedded checkout session.');
  }
  const { error } = await attempt.admin.from('payments')
    .update({
      stripe_checkout_session_id: session.id,
      amount_minor_units: quote.chargeAmountMinorUnits,
      currency: quote.chargeCurrency.toLowerCase(),
      status: 'pending',
      updated_at: new Date().toISOString(),
    })
    .eq('id', attempt.id);
  if (error) throw new GuardianConsentError(503, 'The checkout session could not be saved. Retry safely to continue.');
  if (attempt.zoom_session_id) {
    const { error: bookingError } = await attempt.admin.from('zoom_sessions')
      .update({
        reservation_expires_at: new Date(expiresAt * 1_000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', attempt.zoom_session_id)
      .eq('status', 'pending');
    if (bookingError) throw new GuardianConsentError(503, 'The selected session time could not be reserved.');
  }
  await recordActivityEvent(attempt.admin, {
    actorId: attempt.parent_user_id,
    actorRole: 'parent',
    eventType: 'payment.checkout_started',
    entityType: 'payment',
    entityId: attempt.id,
    route: '/api/payments/checkout',
    source: 'server',
    metadata: {
      plan: quote.planId,
      billingPeriod: quote.billingPeriod,
      currency: quote.currency,
      amountMinorUnits: quote.amountMinorUnits,
      sessionBooking: Boolean(attempt.zoom_session_id),
    },
    dedupeKey: `checkout-started:${attempt.id}:${readCheckoutPaymentMethod(paymentMethod)}`,
  });
  return { clientSecret: session.client_secret, sessionId: session.id };
}

const CHECKOUT_STAGES = new Set(['incomplete', 'load', 'confirm', 'confirm-throw', 'mount', 'verify']);

function readProblemText(value, limit) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, limit);
}

/**
 * A buyer whose card form goes quiet cannot describe the failure, so the page
 * reports the stage and Stripe's error code here. Only the stage and the code
 * are kept — never a card detail, never the buyer's words.
 */
export async function checkoutErrorHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }
  let admin;
  let profile;
  try {
    ({ admin, profile } = await requireAuthenticatedProfile(req, ['parent']));
  } catch (error) {
    return sendApiJson(res, error?.status || 401, { error: 'Sign in to report a checkout problem.' });
  }
  let body;
  try {
    body = readJsonBody(req);
  } catch {
    return sendApiJson(res, 400, { error: 'Invalid JSON body.' });
  }
  const stage = CHECKOUT_STAGES.has(body.stage) ? body.stage : 'confirm';
  const code = readProblemText(body.code, 64) || stage;
  const type = readProblemText(body.type, 40);
  await recordActivityEvent(admin, {
    actorId: profile.id,
    actorRole: 'parent',
    eventType: 'payment.checkout_failed',
    entityType: 'payment',
    entityId: code,
    route: '/api/payments/checkout-error',
    source: 'server',
    metadata: { stage, code, errorType: type || null },
  });
  return sendApiJson(res, 202, { ok: true });
}

export async function checkoutHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    const quote = validatePaidPlan(body.plan, body.billingPeriod, body.currency);
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    const contact = validateCheckoutContact(body, profile);
    const paymentMethod = readCheckoutPaymentMethod(body.paymentMethod);

    // A parent can pay for a subscription at any time. A linked learner and a
    // session time are optional: when both are sent, the checkout also reserves
    // that session. Otherwise it is a plain subscription payment.
    const wantsBooking = Boolean(body.childProfileId || body.startAt);
    let startAt = null;
    if (wantsBooking) {
      if (typeof body.childProfileId !== 'string' || !UUID_PATTERN.test(body.childProfileId)) {
        throw new GuardianConsentError(400, 'Choose a linked learner for this session.');
      }
      const learners = await findVerifiedLearners(admin, profile);
      if (!learners.some((learner) => learner.id === body.childProfileId)) {
        throw new GuardianConsentError(403, 'Choose a learner linked to this parent account.');
      }
      try {
        startAt = validateTutorSlotStartAt(body.startAt);
      } catch (error) {
        throw new GuardianConsentError(400, error.message);
      }
    }

    const origin = getCheckoutOrigin(req);
    const stripe = createStripeClient();
    let attempt = await findOpenAttempt(admin, profile.id);
    let attemptBooking = null;

    if (attempt) {
      const { data, error: bookingError } = await admin.from('zoom_sessions')
        .select('id,child_profile_id,start_at')
        .eq('payment_id', attempt.id)
        .maybeSingle();
      if (bookingError) throw new GuardianConsentError(503, 'Your session reservation could not be checked.');
      attemptBooking = data;
      const hasCurrentPrice = paymentAttemptCurrency(attempt) === quote.chargeCurrency.toLowerCase()
        && paymentAttemptAmount(attempt) === quote.chargeAmountMinorUnits;
      if (!hasCurrentPrice) {
        if (attempt.status !== 'pending' || !attempt.stripe_checkout_session_id) {
          throw new GuardianConsentError(409, 'Your earlier checkout is still being prepared. Try again shortly.');
        }
        const existing = await stripe.checkout.sessions.retrieve(attempt.stripe_checkout_session_id);
        if (existing.status === 'complete') {
          throw new GuardianConsentError(409, 'This payment is being verified. Refresh the page in a moment.');
        }
        if (existing.status === 'open') await stripe.checkout.sessions.expire(existing.id);
        if (attemptBooking?.id) {
          const { error: bookingExpiryError } = await admin.from('zoom_sessions')
            .update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', attemptBooking.id)
            .eq('status', 'pending');
          if (bookingExpiryError) throw new GuardianConsentError(503, 'The previous session reservation could not be released.');
        }
        const { error: paymentExpiryError } = await admin.from('payments')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', attempt.id);
        if (paymentExpiryError) throw new GuardianConsentError(503, 'The previous checkout could not be closed.');
        attempt = null;
        attemptBooking = null;
      }
    }

    if (attempt) {
      const booking = attemptBooking;
      const sameBooking = Boolean(booking?.id
        && wantsBooking
        && attempt.plan === quote.planId
        && attempt.billing_period === quote.billingPeriod
        && booking.child_profile_id === body.childProfileId
        && booking.start_at
        && new Date(booking.start_at).toISOString() === startAt);
      const sameSubscription = !wantsBooking && !booking?.id
        && attempt.plan === quote.planId
        && attempt.billing_period === quote.billingPeriod;
      if (!sameBooking && !sameSubscription) {
        // The parent chose another plan, learner, session time or payment mode.
        // Close the earlier open checkout, then create a fresh attempt.
        if (attempt.status === 'pending' && attempt.stripe_checkout_session_id) {
          const existing = await stripe.checkout.sessions.retrieve(attempt.stripe_checkout_session_id);
          if (existing.status === 'complete') {
            throw new GuardianConsentError(409, 'This payment is being verified. Refresh the page in a moment.');
          }
          if (existing.status === 'open') await stripe.checkout.sessions.expire(existing.id);
        }
        if (booking?.id) {
          const { error: bookingExpiryError } = await admin.from('zoom_sessions')
            .update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', booking.id)
            .eq('status', 'pending');
          if (bookingExpiryError) throw new GuardianConsentError(503, 'The previous session reservation could not be released.');
        }
        const { error: paymentExpiryError } = await admin.from('payments')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', attempt.id);
        if (paymentExpiryError) throw new GuardianConsentError(503, 'The previous checkout could not be closed.');
        attempt = null;
        attemptBooking = null;
      }
    }

    if (attempt) {
      const booking = attemptBooking;
      if (booking?.id) attempt.zoom_session_id = booking.id;
      if (attempt.status === 'pending' && attempt.stripe_checkout_session_id) {
        const existing = await stripe.checkout.sessions.retrieve(attempt.stripe_checkout_session_id);
        const samePaymentMethod = (existing.metadata?.payment_method || 'other') === paymentMethod;
        if (samePaymentMethod && existing.status === 'open' && existing.ui_mode === 'elements' && existing.client_secret) {
          return sendApiJson(res, 200, { clientSecret: existing.client_secret, sessionId: existing.id });
        }
        if (existing.status === 'complete') {
          throw new GuardianConsentError(409, 'This payment is being verified. Refresh the page in a moment.');
        }
        if (existing.status === 'open') await stripe.checkout.sessions.expire(existing.id);
        if (booking?.id) {
          const { error: bookingExpiryError } = await admin.from('zoom_sessions')
            .update({ status: 'expired', updated_at: new Date().toISOString() })
            .eq('id', booking.id)
            .eq('status', 'pending');
          if (bookingExpiryError) throw new GuardianConsentError(503, 'The previous session reservation could not be released.');
        }
        const { error: paymentExpiryError } = await admin.from('payments')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', attempt.id);
        if (paymentExpiryError) throw new GuardianConsentError(503, 'The previous checkout could not be closed.');
        attempt = null;
        attemptBooking = null;
      } else {
        throw new GuardianConsentError(409, 'Your checkout is still being prepared. Try again shortly.');
      }
    }

    if (!attempt) {
      if (wantsBooking) {
        const { data, error } = await admin.rpc('create_zoom_checkout_attempt', {
          p_parent_user_id: profile.id,
          p_child_profile_id: body.childProfileId,
          p_plan: quote.planId,
          p_billing_period: quote.billingPeriod,
          p_amount_minor_units: quote.amountMinorUnits,
          p_start_at: startAt,
          p_idempotency_key: randomUUID(),
        });
        if (error) {
          if (error.code === 'P0001' || error.code === '23505') {
            throw new GuardianConsentError(409, 'That session slot or checkout is no longer available. Refresh the available times and try again.');
          }
          throw new GuardianConsentError(503, 'The session time could not be reserved.');
        }
        const reservation = Array.isArray(data) ? data[0] : data;
        if (!reservation?.payment_id || !reservation?.zoom_session_id) {
          throw new GuardianConsentError(503, 'The session reservation could not be prepared.');
        }
        attempt = {
          id: reservation.payment_id,
          parent_user_id: profile.id,
          plan: quote.planId,
          billing_period: quote.billingPeriod,
          amount_minor_units: quote.chargeAmountMinorUnits,
          currency: quote.chargeCurrency.toLowerCase(),
          display_currency: quote.currency,
          display_amount_minor_units: quote.amountMinorUnits,
          zoom_session_id: reservation.zoom_session_id,
          admin,
        };
      } else {
        const { data, error } = await admin.from('payments')
          .insert({
            parent_user_id: profile.id,
            plan: quote.planId,
            billing_period: quote.billingPeriod,
            amount_minor_units: quote.chargeAmountMinorUnits,
            currency: quote.chargeCurrency.toLowerCase(),
            idempotency_key: randomUUID(),
            status: 'creating',
          })
          .select('id')
          .maybeSingle();
        if (error) {
          console.error('[payments/checkout] Payment record could not be created.', {
            code: error.code,
            message: String(error.message || '').slice(0, 300),
          });
          if (error.code === '23505') {
            throw new GuardianConsentError(409, 'Another checkout is still open. Refresh the page and try again.');
          }
          if (error.code === '23514') {
            throw new GuardianConsentError(400, 'The selected plan or currency is not accepted by the payment system. Choose another currency and try again.');
          }
          throw new GuardianConsentError(503, 'Your checkout could not be prepared. Please try again.');
        }
        if (!data?.id) {
          console.error('[payments/checkout] Payment record insert returned no id.');
          throw new GuardianConsentError(503, 'Your checkout could not be prepared. Please try again.');
        }
        attempt = {
          id: data.id,
          parent_user_id: profile.id,
          plan: quote.planId,
          billing_period: quote.billingPeriod,
          amount_minor_units: quote.chargeAmountMinorUnits,
          currency: quote.chargeCurrency.toLowerCase(),
          display_currency: quote.currency,
          display_amount_minor_units: quote.amountMinorUnits,
          zoom_session_id: null,
          admin,
        };
      }
    }

    try {
      return sendApiJson(res, 200, await createStripeCheckout(stripe, { ...attempt, admin }, quote, origin, contact, paymentMethod));
    } catch (error) {
      await admin.from('payments')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', attempt.id)
        .eq('status', 'creating');
      if (attempt.zoom_session_id) {
        await admin.from('zoom_sessions')
          .update({ status: 'expired', updated_at: new Date().toISOString() })
          .eq('id', attempt.zoom_session_id)
          .eq('status', 'pending');
      }
      await recordActivityEvent(admin, {
        actorId: attempt.parent_user_id,
        actorRole: 'parent',
        eventType: 'payment.failed',
        entityType: 'payment',
        entityId: attempt.id,
        route: '/api/payments/checkout',
        source: 'server',
        metadata: { stage: 'checkout', plan: attempt.plan },
        dedupeKey: `payment-failed:${attempt.id}`,
      });
      throw error;
    }
  } catch (error) {
    const stripeError = describeCheckoutStripeError(error);
    if (stripeError) {
      console.error('[payments/checkout] Stripe request failed.', stripeErrorLog(error));
      return sendApiFailure(res, stripeError, 'payments/checkout');
    }
    return sendApiFailure(res, error, 'payments/checkout');
  }
}

export async function quoteHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const quote = validatePaidPlan(readQuery(req, 'plan'), readQuery(req, 'billing'), readQuery(req, 'currency') || 'USD');
    return sendApiJson(res, 200, quote);
  } catch (error) {
    return sendApiFailure(res, error, 'payments/quote');
  }
}

function dateFromUnixSeconds(value) {
  return Number.isInteger(value) && value > 0 ? new Date(value * 1_000).toISOString() : null;
}

/**
 * Stripe creates the subscription just after the payment clears, so the first
 * look can miss it. A missing subscription is a wait; anything else is a real
 * fault and is raised.
 */
async function retrieveSubscription(stripe, subscriptionId) {
  try {
    return await stripe.subscriptions.retrieve(subscriptionId);
  } catch (error) {
    if (error?.code === 'resource_missing' || error?.statusCode === 404) return null;
    throw error;
  }
}

function getSubscriptionPeriod(subscription) {
  const item = subscription.items?.data?.[0];
  return {
    current_period_start: dateFromUnixSeconds(item?.current_period_start ?? subscription.current_period_start),
    current_period_end: dateFromUnixSeconds(item?.current_period_end ?? subscription.current_period_end),
  };
}

async function saveStripeSubscription(admin, subscription, attempt) {
  const { current_period_start, current_period_end } = getSubscriptionPeriod(subscription);
  const record = {
    parent_user_id: attempt.parent_user_id,
    plan: attempt.plan,
    billing_period: attempt.billing_period,
    stripe_subscription_id: subscription.id,
    stripe_customer_id: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id,
    currency: (attempt.currency || subscription.items?.data?.[0]?.price?.currency || 'ngn').toLowerCase(),
    status: subscription.status,
    current_period_start,
    current_period_end,
    cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from('subscriptions')
    .upsert(record, { onConflict: 'stripe_subscription_id' });
  if (error) throw new GuardianConsentError(503, 'The verified subscription could not be saved.');
  return record;
}

async function createZoomSessionMeeting(admin, booking) {
  if (booking.status === 'confirmed'
    && booking.zoom_meeting_id
    && booking.join_url
    && booking.meeting_password) {
    return booking;
  }
  if (booking.status !== 'pending') {
    throw new GuardianConsentError(503, 'This payment is verified, but its Zoom session needs review.');
  }

  const { data: claimed, error: claimError } = await admin.from('zoom_sessions')
    .update({ status: 'creating', updated_at: new Date().toISOString() })
    .eq('id', booking.id)
    .eq('status', 'pending')
    .select('id,start_at,duration_minutes')
    .maybeSingle();
  if (claimError) throw new GuardianConsentError(503, 'The Zoom session could not be claimed for creation.');
  if (!claimed) {
    const { data: current, error } = await admin.from('zoom_sessions')
      .select('id,status,zoom_meeting_id,join_url,meeting_password,start_at,duration_minutes,child_profile_id,parent_user_id')
      .eq('id', booking.id)
      .maybeSingle();
    if (error) throw new GuardianConsentError(503, 'The Zoom session status could not be checked.');
    if (current?.status === 'confirmed'
      && current.zoom_meeting_id
      && current.join_url
      && current.meeting_password) return current;
    throw new GuardianConsentError(503, 'The Zoom session is already being prepared. Stripe may retry this event.');
  }

  let meeting;
  try {
    meeting = await createZoomMeeting({
      startAt: claimed.start_at,
      durationMinutes: claimed.duration_minutes,
      topic: 'Idilewa Learning Session',
    });
  } catch {
    console.error('[payments] Zoom meeting creation did not complete; the reserved session needs review.');
    throw new GuardianConsentError(503, 'The payment is verified, but the Zoom session could not be created.');
  }

  const { data: saved, error: saveError } = await admin.from('zoom_sessions')
    .update({
      status: 'confirmed',
      zoom_meeting_id: meeting.id,
      join_url: meeting.join_url,
      meeting_password: meeting.password,
      updated_at: new Date().toISOString(),
    })
    .eq('id', booking.id)
    .eq('status', 'creating')
    .select('id,parent_user_id,child_profile_id,start_at,duration_minutes,status,zoom_meeting_id,join_url,meeting_password')
    .maybeSingle();
  if (saveError || !saved) {
    console.error('[payments] Zoom meeting details could not be saved; the reserved session needs review.');
    throw new GuardianConsentError(503, 'The payment is verified, but the Zoom session could not be saved.');
  }
  return saved;
}

async function sendPaymentReceipt(admin, attempt, subscriptionId, zoomSession = null) {
  const { data: claim, error: claimError } = await admin.from('payments')
    .update({ receipt_status: 'sending', updated_at: new Date().toISOString() })
    .eq('id', attempt.id)
    .eq('receipt_status', 'pending')
    .select('id')
    .maybeSingle();
  if (claimError) {
    console.error('[payments] Receipt delivery could not be claimed.');
    return false;
  }
  if (!claim) {
    const { data: receipt, error } = await admin.from('payments')
      .select('receipt_status')
      .eq('id', attempt.id)
      .maybeSingle();
    return !error && receipt?.receipt_status === 'sent';
  }

  let delivered = false;
  try {
    const { data: parent, error: parentError } = await admin.from('profiles')
      .select('email,name')
      .eq('id', attempt.parent_user_id)
      .eq('role', 'parent')
      .maybeSingle();
    if (parentError || !parent?.email) throw new GuardianConsentError(503, 'The receipt recipient could not be loaded.');

    const recipients = [normalizeEmail(parent.email)];
    let learnerName = 'your learner';
    if (zoomSession) {
      const learners = await findVerifiedLearners(admin, {
        id: attempt.parent_user_id,
        email: parent.email,
      });
      const learner = learners.find(({ id }) => id === zoomSession.child_profile_id);
      if (learner) {
        recipients.push(normalizeEmail(learner.email));
        learnerName = learner.name;
      }
    }

    const sessionText = zoomSession
      ? `\n\nYour ${ZOOM_SESSION_DURATION_MINUTES}-minute Idilewa learning session for ${learnerName} is scheduled for ${formatTutorSessionTime(zoomSession.start_at)} (${ZOOM_TIME_ZONE}). Join: ${zoomSession.join_url}\nMeeting password: ${zoomSession.meeting_password}`
      : '';
    const sessionHtml = zoomSession
      ? `<p>Your ${ZOOM_SESSION_DURATION_MINUTES}-minute Idilewa learning session for ${escapeEmailHtml(learnerName)} is scheduled for ${escapeEmailHtml(formatTutorSessionTime(zoomSession.start_at))} (${ZOOM_TIME_ZONE}).</p><p><a href="${escapeEmailHtml(zoomSession.join_url)}">Join your Zoom session</a></p><p>Meeting password: <strong>${escapeEmailHtml(zoomSession.meeting_password)}</strong></p>`
      : '';
    await sendGuardianEmail({
      to: recipients,
      subject: zoomSession ? 'Your Idilewa learning session is confirmed' : 'Your Idilewa subscription is confirmed',
      text: `Hello ${parent.name || 'Parent'},\n\nYour ${attempt.plan} subscription is active. Stripe subscription reference: ${subscriptionId}.${sessionText}`,
      html: `<p>Hello ${escapeEmailHtml(parent.name || 'Parent')},</p><p>Your ${attempt.plan} subscription is active. Your receipt and payment details are available in your Stripe payment confirmation.</p>${sessionHtml}`,
    });
    delivered = true;
  } catch {
    console.error('[payments] Subscription is active, but receipt email delivery failed.');
  }

  const { error } = await admin.from('payments')
    .update({
      receipt_status: delivered ? 'sent' : 'failed',
      updated_at: new Date().toISOString(),
    })
    .eq('id', attempt.id);
  if (error) console.error('[payments] Receipt delivery status could not be saved.');
  return delivered;
}

async function keepCheckoutPending(admin, attempt, session, subscriptionId, booking) {
  const updatedAt = new Date().toISOString();
  const { error: paymentError } = await admin.from('payments')
    .update({
      stripe_checkout_session_id: session.id,
      ...(typeof subscriptionId === 'string' && subscriptionId
        ? { stripe_subscription_id: subscriptionId }
        : {}),
      status: 'pending',
      updated_at: updatedAt,
    })
    .eq('id', attempt.id);
  if (paymentError) throw new GuardianConsentError(503, 'The payment status could not be saved.');

  if (booking?.status === 'pending') {
    const { error: bookingError } = await admin.from('zoom_sessions')
      .update({
        reservation_expires_at: new Date(Date.now() + ASYNC_PAYMENT_RESERVATION_MS).toISOString(),
        updated_at: updatedAt,
      })
      .eq('id', booking.id)
      .eq('status', 'pending');
    if (bookingError) throw new GuardianConsentError(503, 'The pending payment session could not be reserved.');
  }
  return { status: 'pending', attempt, subscriptionId };
}

/** The single fulfilment path, shared by /api/payments/verify and the webhook. */
export async function persistCompletedSession(admin, stripe, session) {
  const attemptId = session.metadata?.payment_attempt_id;
  if (typeof attemptId !== 'string' || !UUID_PATTERN.test(attemptId)) {
    throw new GuardianConsentError(400, 'The Stripe session is not associated with a valid checkout.');
  }
  const { data: attempt, error } = await admin.from('payments')
    .select('id,parent_user_id,plan,billing_period,amount_minor_units,currency,status,stripe_checkout_session_id,receipt_status')
    .eq('id', attemptId)
    .maybeSingle();
  if (error || !attempt) throw new GuardianConsentError(503, 'The payment record could not be verified.');
  const { data: booking, error: bookingError } = await admin.from('zoom_sessions')
    .select('id,parent_user_id,child_profile_id,start_at,duration_minutes,status,zoom_meeting_id,join_url,meeting_password')
    .eq('payment_id', attempt.id)
    .eq('parent_user_id', attempt.parent_user_id)
    .maybeSingle();
  if (bookingError) throw new GuardianConsentError(503, 'The learner session could not be checked.');
  if (attempt.stripe_checkout_session_id && attempt.stripe_checkout_session_id !== session.id) {
    throw new GuardianConsentError(409, 'This Stripe session does not match the saved payment.');
  }

  const verifiedAttempt = {
    ...attempt,
    stripe_checkout_session_id: session.id,
    ...(booking ? { zoom_session_id: booking.id } : {}),
  };
  // A card that is still inside a 3DS challenge, or a session Stripe has not
  // closed yet, is a wait. Answering with a refusal here is how a charged card
  // ends up with no subscription and a parent who has paid for nothing.
  if (session.status !== 'complete' || !sessionIsSettled(session)) {
    return keepCheckoutPending(admin, attempt, session, null, booking);
  }
  const subscriptionId = verifyStripeSession(session, verifiedAttempt, { requirePaid: false });
  if (!subscriptionId) {
    return keepCheckoutPending(admin, attempt, session, null, booking);
  }
  const subscription = typeof session.subscription === 'object' && session.subscription
    ? session.subscription
    : await retrieveSubscription(stripe, subscriptionId);
  if (!subscription || (subscription.status !== 'active' && subscription.status !== 'trialing')) {
    return keepCheckoutPending(admin, attempt, session, subscriptionId, booking);
  }

  await saveStripeSubscription(admin, subscription, attempt);
  const { error: paymentError } = await admin.from('payments')
    .update({
      stripe_checkout_session_id: session.id,
      stripe_subscription_id: subscriptionId,
      status: 'succeeded',
      paid_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', attempt.id);
  if (paymentError) throw new GuardianConsentError(503, 'The verified payment could not be saved.');
  await recordActivityEvent(admin, {
    actorId: attempt.parent_user_id,
    actorRole: 'parent',
    eventType: 'payment.succeeded',
    entityType: 'payment',
    entityId: attempt.id,
    route: '/api/payments/webhook',
    source: 'webhook',
    metadata: {
      plan: attempt.plan,
      billingPeriod: attempt.billing_period,
      amountMinorUnits: attempt.amount_minor_units,
      currency: attempt.currency,
      renewal: false,
      sessionBooking: Boolean(booking?.id),
    },
    dedupeKey: `payment-succeeded:${attempt.id}`,
  });
  const zoomSession = booking ? await createZoomSessionMeeting(admin, booking) : null;
  const receiptSent = await sendPaymentReceipt(admin, attempt, subscriptionId, zoomSession);
  return {
    status: 'paid',
    attempt,
    subscriptionId,
    receiptSent,
    zoomSessionConfirmed: Boolean(zoomSession),
  };
}

export async function verifyHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    if (typeof body.sessionId !== 'string' || !STRIPE_SESSION_ID_PATTERN.test(body.sessionId)) {
      throw new GuardianConsentError(400, 'A valid Stripe checkout session is required.');
    }
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    const { data: attempt, error } = await admin.from('payments')
      .select('id,parent_user_id,plan,billing_period,amount_minor_units,currency,status,stripe_checkout_session_id,receipt_status')
      .eq('parent_user_id', profile.id)
      .eq('stripe_checkout_session_id', body.sessionId)
      .maybeSingle();
    if (error || !attempt) throw new GuardianConsentError(404, 'This checkout does not belong to your parent account.');

    const stripe = createStripeClient();
    const session = await stripe.checkout.sessions.retrieve(body.sessionId);
    const result = await persistCompletedSession(admin, stripe, session);
    return sendApiJson(res, 200, {
      status: result.status,
      plan: attempt.plan,
      billingPeriod: attempt.billing_period,
      amountMinorUnits: attempt.amount_minor_units,
      currency: attempt.currency.toUpperCase(),
      ...(result.status === 'paid' ? {
        receiptSent: result.receiptSent,
        zoomSessionConfirmed: result.zoomSessionConfirmed,
      } : {}),
    });
  } catch (error) {
    return sendApiFailure(res, error, 'payments/verify');
  }
}

/**
 * Stripe signs the exact bytes it sent, so a parsed body is useless. The host
 * parses application/json before the handler runs, which is the content type
 * Stripe uses, so the stream is tried first and the parsed body only remains as
 * a fallback for a runtime that has already drained it.
 */
async function readBodyStream(req) {
  if (req.readableEnded || req.destroyed) return Buffer.alloc(0);
  const chunks = [];
  let length = 0;
  try {
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      length += buffer.length;
      if (length > 1_000_000) throw new GuardianConsentError(413, 'The webhook payload is too large.');
      chunks.push(buffer);
    }
  } catch (error) {
    if (error instanceof GuardianConsentError) throw error;
    return Buffer.alloc(0);
  }
  return Buffer.concat(chunks);
}

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);

  const streamed = await readBodyStream(req);
  if (streamed.length > 0) return streamed;
  if (req.body && typeof req.body === 'object') {
    throw new GuardianConsentError(400, 'The webhook must be delivered as an unparsed request body.');
  }
  return streamed;
}

function stripeWebhookSecret() {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_LIVE_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith('whsec_')) {
    throw new GuardianConsentError(503, 'Stripe webhook verification is not configured.');
  }
  return secret;
}

async function storeWebhookEvent(admin, event) {
  const { error } = await admin.from('billing_webhook_events')
    .insert({ event_id: event.id, event_type: event.type, processed_at: new Date().toISOString() });
  if (error?.code === '23505') return;
  if (error) throw new GuardianConsentError(503, 'The verified payment event could not be recorded.');
}

async function processStripeEvent(admin, stripe, event) {
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session = await stripe.checkout.sessions.retrieve(event.data.object.id);
    const result = await persistCompletedSession(admin, stripe, session);
    if (result.status !== 'paid' && sessionIsSettled(session) && !result.subscriptionId) {
      // The money is in and Stripe has not attached the subscription yet. A
      // non-2xx answer is the only thing that makes Stripe deliver this event
      // again, and that retry is what activates the plan when the buyer has
      // already closed the tab. The event is not stored, so nothing is lost.
      throw new GuardianConsentError(503, 'Stripe is still completing this subscription.');
    }
    return;
  }

  if (event.type === 'checkout.session.async_payment_failed' || event.type === 'checkout.session.expired') {
    const session = event.data.object;
    const attemptId = session.metadata?.payment_attempt_id;
    if (!UUID_PATTERN.test(attemptId || '')) throw new GuardianConsentError(400, 'The Stripe event has no valid payment record.');
    const status = event.type === 'checkout.session.expired' ? 'expired' : 'failed';
    const { error } = await admin.from('payments')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', attemptId)
      .eq('stripe_checkout_session_id', session.id)
      .in('status', ['creating', 'pending']);
    if (error) throw new GuardianConsentError(503, 'The checkout status could not be saved.');
    const { error: bookingError } = await admin.from('zoom_sessions')
      .update({ status: 'expired', updated_at: new Date().toISOString() })
      .eq('payment_id', attemptId)
      .eq('status', 'pending');
    if (bookingError) throw new GuardianConsentError(503, 'The expired session reservation could not be released.');
    await recordActivityEvent(admin, {
      actorId: session.metadata?.parent_user_id || null,
      actorRole: 'parent',
      eventType: 'payment.failed',
      entityType: 'payment',
      entityId: attemptId,
      route: '/api/payments/webhook',
      source: 'webhook',
      metadata: { reason: status, stage: 'checkout' },
      dedupeKey: `payment-failed:${event.id}`,
    });
    return;
  }

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const subscription = event.data.object;
    const { error } = await admin.from('subscriptions')
      .update({
        status: subscription.status,
        current_period_start: getSubscriptionPeriod(subscription).current_period_start,
        current_period_end: getSubscriptionPeriod(subscription).current_period_end,
        cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
        updated_at: new Date().toISOString(),
      })
      .eq('stripe_subscription_id', subscription.id);
    if (error) throw new GuardianConsentError(503, 'The subscription update could not be saved.');
    await recordActivityEvent(admin, {
      actorId: subscription.metadata?.parent_user_id || null,
      actorRole: 'parent',
      eventType: event.type === 'customer.subscription.deleted' ? 'subscription.canceled' : 'subscription.changed',
      entityType: 'subscription',
      entityId: subscription.id,
      route: '/api/payments/webhook',
      source: 'webhook',
      metadata: {
        status: subscription.status,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
      },
      dedupeKey: `stripe-subscription:${event.id}`,
    });
    return;
  }

  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded' || event.type === 'invoice.payment_failed') {
    const invoice = event.data.object;
    const subscriptionId = typeof invoice.subscription === 'string'
      ? invoice.subscription
      : invoice.subscription?.id
        || invoice.parent?.subscription_details?.subscription;
    if (typeof subscriptionId !== 'string') return;

    const { data: existingSubscription, error: lookupError } = await admin.from('subscriptions')
      .select('parent_user_id,plan,billing_period,currency')
      .eq('stripe_subscription_id', subscriptionId)
      .maybeSingle();
    if (lookupError) throw new GuardianConsentError(503, 'The subscription could not be loaded for its billing event.');

    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (existingSubscription) {
      await saveStripeSubscription(admin, subscription, existingSubscription);
    }
    if (event.type === 'invoice.payment_failed') {
      const { error } = await admin.from('subscriptions')
        .update({ status: 'past_due', updated_at: new Date().toISOString() })
        .eq('stripe_subscription_id', subscriptionId);
      if (error) throw new GuardianConsentError(503, 'The failed renewal status could not be saved.');
      await recordActivityEvent(admin, {
        actorId: existingSubscription?.parent_user_id || subscription.metadata?.parent_user_id || null,
        actorRole: 'parent',
        eventType: 'payment.failed',
        entityType: 'invoice',
        entityId: invoice.id,
        route: '/api/payments/webhook',
        source: 'webhook',
        metadata: { reason: 'renewal_failed', renewal: true },
        dedupeKey: `invoice-failed:${invoice.id}`,
      });
      return;
    }
    if (!existingSubscription) return;

    const amountMinorUnits = Number(invoice.amount_paid);
    const currency = (invoice.currency || '').toLowerCase();
    const expectedCurrency = (existingSubscription.currency || 'ngn').toLowerCase();
    if (currency !== expectedCurrency || !Number.isSafeInteger(amountMinorUnits) || amountMinorUnits < 0) {
      throw new GuardianConsentError(409, 'The renewal amount or currency did not match the subscription.');
    }
    if (amountMinorUnits > 0) {
      const { error } = await admin.from('payments').upsert({
        parent_user_id: existingSubscription.parent_user_id,
        plan: existingSubscription.plan,
        billing_period: existingSubscription.billing_period,
        amount_minor_units: amountMinorUnits,
        currency,
        stripe_subscription_id: subscriptionId,
        stripe_invoice_id: invoice.id,
        status: 'succeeded',
        paid_at: new Date().toISOString(),
      }, { onConflict: 'stripe_invoice_id' });
      if (error) throw new GuardianConsentError(503, 'The renewal payment could not be recorded.');
    }
    if (amountMinorUnits > 0) {
      const { data: payment, error: paymentError } = await admin.from('payments')
        .select('id,parent_user_id,receipt_status')
        .eq('stripe_invoice_id', invoice.id)
        .maybeSingle();
      if (paymentError || !payment) throw new GuardianConsentError(503, 'The renewal receipt could not be prepared.');
      await recordActivityEvent(admin, {
        actorId: payment.parent_user_id || null,
        actorRole: 'parent',
        eventType: 'payment.succeeded',
        entityType: 'payment',
        entityId: payment.id,
        route: '/api/payments/webhook',
        source: 'webhook',
        metadata: {
          plan: existingSubscription.plan,
          billingPeriod: existingSubscription.billing_period,
          amountMinorUnits,
          currency,
          renewal: true,
        },
        dedupeKey: `invoice-paid:${invoice.id}`,
      });
      await sendPaymentReceipt(admin, payment, subscriptionId);
    }
  }

}

export async function historyHandler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    const [
      { data: subscriptions, error: subscriptionError },
      { data: payments, error: paymentError },
    ] = await Promise.all([
      admin.from('subscriptions')
        .select('id,plan,billing_period,status,current_period_start,current_period_end,cancel_at_period_end,created_at')
        .eq('parent_user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(10),
      admin.from('payments')
        .select('id,plan,billing_period,amount_minor_units,currency,status,receipt_status,paid_at,created_at')
        .eq('parent_user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(25),
    ]);
    if (subscriptionError || paymentError) {
      throw new GuardianConsentError(503, 'Your subscription history could not be loaded.');
    }
    return sendApiJson(res, 200, { subscriptions: subscriptions || [], payments: payments || [] });
  } catch (error) {
    return sendApiFailure(res, error, 'payments/history');
  }
}

export async function cancelSubscriptionHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const body = readJsonBody(req);
    if (typeof body.subscriptionId !== 'string' || !UUID_PATTERN.test(body.subscriptionId)) {
      throw new GuardianConsentError(400, 'Choose a valid subscription to cancel.');
    }
    const { admin, profile } = await requireAuthenticatedProfile(req, ['parent']);
    const { data: subscription, error } = await admin.from('subscriptions')
      .select('id,stripe_subscription_id,status,cancel_at_period_end')
      .eq('id', body.subscriptionId)
      .eq('parent_user_id', profile.id)
      .maybeSingle();
    if (error || !subscription) throw new GuardianConsentError(404, 'That subscription was not found.');
    if (subscription.cancel_at_period_end) {
      return sendApiJson(res, 200, { message: 'Your subscription is already set to end at the current billing date.' });
    }
    if (!['active', 'trialing', 'past_due'].includes(subscription.status)) {
      throw new GuardianConsentError(409, 'This subscription can no longer be cancelled.');
    }

    const stripe = createStripeClient();
    const providerSubscription = await stripe.subscriptions.retrieve(subscription.stripe_subscription_id);
    if (providerSubscription.metadata?.parent_user_id !== profile.id) {
      throw new GuardianConsentError(403, 'This subscription does not belong to your parent account.');
    }
    const updated = await stripe.subscriptions.update(subscription.stripe_subscription_id, {
      cancel_at_period_end: true,
    });
    const { error: updateError } = await admin.from('subscriptions')
      .update({
        status: updated.status,
        cancel_at_period_end: true,
        current_period_end: getSubscriptionPeriod(updated).current_period_end,
        updated_at: new Date().toISOString(),
      })
      .eq('id', subscription.id)
      .eq('parent_user_id', profile.id);
    if (updateError) throw new GuardianConsentError(503, 'Cancellation was accepted, but its status could not be saved.');
    await recordActivityEvent(admin, {
      actorId: profile.id,
      actorRole: 'parent',
      eventType: 'subscription.changed',
      entityType: 'subscription',
      entityId: subscription.id,
      route: '/api/payments/cancel-subscription',
      source: 'server',
      metadata: { cancelAtPeriodEnd: true, status: updated.status },
      dedupeKey: `subscription-cancel-request:${subscription.id}`,
    }, req);
    return sendApiJson(res, 200, {
      message: 'Your subscription will remain active until the end of the current billing period.',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: getSubscriptionPeriod(updated).current_period_end,
    });
  } catch (error) {
    return sendApiFailure(res, error, 'payments/cancel');
  }
}

export async function webhookHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendApiJson(res, 405, { error: 'Method not allowed.' });
  }

  try {
    const signature = req.headers?.['stripe-signature'];
    if (typeof signature !== 'string') throw new GuardianConsentError(400, 'The Stripe signature is missing.');
    const stripe = createStripeClient();
    const rawBody = await readRawBody(req);
    const webhookSecret = stripeWebhookSecret();
    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch {
      throw new GuardianConsentError(400, 'The Stripe webhook signature is invalid.');
    }

    const admin = createGuardianAdmin();
    const { data: processed, error: eventError } = await admin.from('billing_webhook_events')
      .select('event_id')
      .eq('event_id', event.id)
      .maybeSingle();
    if (eventError) throw new GuardianConsentError(503, 'The Stripe event status could not be checked.');
    if (processed) return sendApiJson(res, 200, { received: true, duplicate: true });

    await processStripeEvent(admin, stripe, event);
    await storeWebhookEvent(admin, event);
    return sendApiJson(res, 200, { received: true });
  } catch (error) {
    return sendApiFailure(res, error, 'payments/webhook');
  }
}
