import { timingSafeEqual } from 'node:crypto';
import { sendBrevoEmail } from './brevoEmail.js';
import {
  createGuardianAdmin,
  GuardianConsentError,
  readJsonBody,
} from './guardianConsent.js';
import {
  requireAuthenticatedProfile,
  sendApiFailure,
  sendApiJson,
} from './authenticatedRequest.js';
import { validatePushSubscription } from './familyTasksHandler.js';
import { firebaseConfigured, firebaseDiagnostics, firebaseWebConfig } from './firebasePush.js';
import { pushTransportConfigured, sendPush } from './pushTransport.js';

const EMAIL_BATCH_SIZE = 50;
const PUSH_BATCH_SIZE = 25;
const MAX_RECIPIENTS = 1000;
const AUDIENCES = new Set(['all', 'parents', 'tutors', 'learners', 'adults']);
function hasDispatchSecret(req) {
  const expected = process.env.BROADCAST_DISPATCH_SECRET;
  const authorization = req.headers?.authorization || req.headers?.Authorization;
  if (!expected || expected.length < 32 || typeof authorization !== 'string') return false;
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]+)$/);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const configured = Buffer.from(expected);
  return provided.length === configured.length && timingSafeEqual(provided, configured);
}

function normalizeAudience(value) {
  return AUDIENCES.has(value) ? value : 'all';
}

function normalizeChannels(value) {
  const channels = Array.isArray(value) ? value.filter((channel) => ['email', 'push'].includes(channel)) : [];
  return [...new Set(channels)];
}

function validateDispatchBody(body) {
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  const html = typeof body.html === 'string' ? body.html : '';
  const plainText = typeof body.text === 'string' ? body.text : '';
  const audience = normalizeAudience(body.audience);
  const channels = normalizeChannels(body.channels);
  if (!subject || subject.length > 160) throw new GuardianConsentError(400, 'Add a subject for this broadcast.');
  if (!title || title.length > 120) throw new GuardianConsentError(400, 'Add a headline for this broadcast.');
  if (!text || text.length > 4000) throw new GuardianConsentError(400, 'Add the broadcast message.');
  if (!channels.length) throw new GuardianConsentError(400, 'Choose email, phone alerts, or both.');
  if (channels.includes('email') && (!html || !plainText)) {
    throw new GuardianConsentError(400, 'The email body is missing.');
  }
  return {
    subject,
    title,
    text,
    html,
    plainText,
    audience,
    channels,
    ctaUrl: typeof body.ctaUrl === 'string' ? body.ctaUrl.slice(0, 500) : '',
    pushUrl: typeof body.pushUrl === 'string' && body.pushUrl.startsWith('/') ? body.pushUrl.slice(0, 500) : '/',
  };
}

async function loadRecipients(admin, audience) {
  let query = admin
    .from('profiles')
    .select('id,email,name,role,phone')
    .not('email', 'is', null)
    .order('created_at', { ascending: true })
    .limit(MAX_RECIPIENTS);
  if (audience === 'parents') query = query.eq('role', 'parent');
  else if (audience === 'tutors') query = query.eq('role', 'educator');
  else if (audience === 'learners') query = query.in('role', ['child', 'adult']);
  else if (audience === 'adults') query = query.eq('role', 'adult');
  const { data, error } = await query;
  if (error) throw new GuardianConsentError(503, 'The audience could not be loaded.');
  return (data || []).filter((profile) => Boolean(profile.email));
}

async function loadPushSubscriptions(admin, profileIds) {
  if (!profileIds.length) return [];
  const { data, error } = await admin
    .from('family_task_push_subscriptions')
    .select('id,profile_id,endpoint,subscription')
    .in('profile_id', profileIds)
    .limit(MAX_RECIPIENTS);
  if (error) throw new GuardianConsentError(503, 'The phone alert audience could not be loaded.');
  return data || [];
}

async function deliverEmail(recipients, payload) {
  let sent = 0;
  let failed = 0;
  // Each family gets its own message. A shared To: header would expose every
  // address in the audience to everyone else.
  for (let index = 0; index < recipients.length; index += EMAIL_BATCH_SIZE) {
    const batch = recipients.slice(index, index + EMAIL_BATCH_SIZE);
    await Promise.all(batch.map(async (recipient) => {
      try {
        await sendBrevoEmail({
          to: recipient.email,
          subject: payload.subject,
          html: payload.html,
          text: payload.plainText,
        });
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error('[broadcast] An email could not be delivered.', error);
      }
    }));
  }
  return { sent, failed };
}

async function deliverPush(admin, profileIds, payload) {
  if (!pushTransportConfigured()) {
    throw new GuardianConsentError(503, 'Phone alerts are not configured yet.');
  }
  const subscriptions = await loadPushSubscriptions(admin, profileIds);
  let sent = 0;
  let failed = 0;
  const expired = [];
  for (let index = 0; index < subscriptions.length; index += PUSH_BATCH_SIZE) {
    const batch = subscriptions.slice(index, index + PUSH_BATCH_SIZE);
    await Promise.all(batch.map(async (item) => {
      try {
        await sendPush(item, {
          id: `broadcast-${Date.now()}-${item.id}`,
          title: payload.title,
          body: payload.text.slice(0, 240),
          url: payload.pushUrl,
          category: 'broadcast',
          sound: 'chime',
        }, { ttl: 86_400, urgency: 'normal' });
        sent += 1;
      } catch (error) {
        const statusCode = Number(error?.statusCode);
        if (statusCode === 404 || statusCode === 410) {
          expired.push(item.id);
          return;
        }
        failed += 1;
        console.error('[broadcast] A phone alert could not be delivered.', error);
      }
    }));
  }
  if (expired.length) {
    const { error } = await admin.from('family_task_push_subscriptions').delete().in('id', expired);
    if (error) console.error('[broadcast] Expired phone alert subscriptions could not be cleaned up.');
  }
  return { sent, failed, devices: subscriptions.length };
}

export async function deliverBroadcast(body) {
  const payload = validateDispatchBody(body);
  const admin = createGuardianAdmin();
  const recipients = await loadRecipients(admin, payload.audience);
  const profileIds = recipients.map((recipient) => recipient.id);
  const result = {
    audience: payload.audience,
    emailRecipients: payload.channels.includes('email') ? recipients.length : 0,
    emailSent: 0,
    emailFailed: 0,
    pushRecipients: 0,
    pushDevices: 0,
    pushSent: 0,
    pushFailed: 0,
  };

  if (body.dryRun === true) return { ...result, dryRun: true };

  try {
    if (payload.channels.includes('email')) {
      const email = await deliverEmail(recipients, payload);
      result.emailSent = email.sent;
      result.emailFailed = email.failed;
    }
    if (payload.channels.includes('push')) {
      const push = await deliverPush(admin, profileIds, payload);
      result.pushRecipients = recipients.length;
      result.pushDevices = push.devices;
      result.pushSent = push.sent;
      result.pushFailed = push.failed;
    }
    if (payload.channels.includes('email')
      && result.emailRecipients > 0
      && result.emailSent === 0
      && result.emailFailed > 0) {
      throw new GuardianConsentError(502, 'The email provider refused every message in this broadcast.');
    }
  } catch (error) {
    if (error instanceof GuardianConsentError) throw error;
    throw new GuardianConsentError(502, 'Some broadcast messages could not be delivered.');
  }
  return result;
}

export async function broadcastHandler(req, res) {
  try {
  const url = new URL(req.url || '/', 'https://idilewa.local');
  const action = url.searchParams.get('action') || 'config';

  if (req.method === 'GET' && action === 'config') {
    const payload = {
      publicKey: process.env.VAPID_PUBLIC_KEY || '',
      firebase: firebaseConfigured() ? firebaseWebConfig() : null,
      configured: pushTransportConfigured(),
    };
    if (url.searchParams.get('probe') === '1') payload.diagnostics = await firebaseDiagnostics();
    return sendApiJson(res, 200, payload);
  }

  if (req.method === 'POST' && action === 'subscribe') {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['child', 'adult', 'parent', 'educator']);
    const body = readJsonBody(req);
    if (!pushTransportConfigured()) {
      throw new GuardianConsentError(503, 'Phone alerts are not configured yet.');
    }
    let subscription;
    let endpoint;
    if (body.provider === 'fcm') {
      if (!firebaseConfigured()) {
        throw new GuardianConsentError(503, 'Firebase phone alerts are not configured yet.');
      }
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      if (token.length < 32 || token.length > 2000 || /\s/.test(token)) {
        throw new GuardianConsentError(400, 'This Firebase device token is invalid.');
      }
      subscription = { provider: 'fcm', token };
      endpoint = `fcm:${token}`;
    } else {
      subscription = validatePushSubscription(body.subscription);
      endpoint = subscription.endpoint;
    }
    const { data: existing, error: existingError } = await admin
      .from('family_task_push_subscriptions')
      .select('id')
      .eq('profile_id', profile.id)
      .eq('endpoint', endpoint)
      .maybeSingle();
    if (existingError) throw new GuardianConsentError(503, 'This device could not be checked.');
    if (!existing) {
      const { count, error: countError } = await admin
        .from('family_task_push_subscriptions')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', profile.id);
      if (countError) throw new GuardianConsentError(503, 'This device could not be checked.');
      if (count >= 5) throw new GuardianConsentError(409, 'This account already has phone alerts on five devices.');
    }
    const { error } = await admin.from('family_task_push_subscriptions').upsert({
      profile_id: profile.id,
      endpoint,
      subscription,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'profile_id,endpoint' });
    if (error) throw new GuardianConsentError(503, 'This device could not be registered for phone alerts.');
    return sendApiJson(res, 201, { message: 'Phone alerts are on for this device.' });
  }

  if (req.method === 'POST' && action === 'unsubscribe') {
    const { admin, profile } = await requireAuthenticatedProfile(req, ['child', 'adult', 'parent', 'educator']);
    const body = readJsonBody(req);
    if (typeof body.endpoint !== 'string' || body.endpoint.length > 2048) {
      throw new GuardianConsentError(400, 'This device subscription is invalid.');
    }
    const { error } = await admin
      .from('family_task_push_subscriptions')
      .delete()
      .eq('profile_id', profile.id)
      .eq('endpoint', body.endpoint);
    if (error) throw new GuardianConsentError(503, 'This device could not be removed.');
    return sendApiJson(res, 200, { message: 'Phone alerts are off for this device.' });
  }

  if (req.method === 'POST' && action === 'dispatch') {
    if (!hasDispatchSecret(req)) {
      throw new GuardianConsentError(401, 'Broadcast dispatch is not authorised.');
    }
    const body = readJsonBody(req);
    const result = await deliverBroadcast(body);
    return sendApiJson(res, 200, { ok: true, ...result });
  }

  throw new GuardianConsentError(404, 'Broadcast endpoint not found.');
  } catch (error) {
    return sendApiFailure(res, error, 'broadcast');
  }
}

export default broadcastHandler;
