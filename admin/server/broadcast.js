import { countRows, insertRow, selectRows, updateRows } from './supabase.js';
import { renderBroadcastEmail } from './broadcastEmail.js';

const TEMPLATES = new Set([
  'announcement', 'newsletter', 'event', 'learning', 'payment', 'safety', 'celebration',
]);
const AUDIENCES = new Set(['all', 'parents', 'tutors', 'learners', 'adults']);
const CHANNELS = new Set(['email', 'push']);

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validateCtaUrl(value) {
  const candidate = clean(value, 500) || 'https://idilewa.com';
  if (candidate.startsWith('/')) {
    if (candidate.startsWith('//')) throw Object.assign(new Error('Choose a valid link.'), { statusCode: 400 });
    return `https://idilewa.com${candidate}`;
  }
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw Object.assign(new Error('Choose a valid link.'), { statusCode: 400 });
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    throw Object.assign(new Error('Choose a valid link.'), { statusCode: 400 });
  }
  return parsed.href;
}

export function validateBroadcastInput(body) {
  const template = TEMPLATES.has(body?.template) ? body.template : '';
  const audience = AUDIENCES.has(body?.audience) ? body.audience : '';
  const channels = Array.isArray(body?.channels)
    ? [...new Set(body.channels.filter((channel) => CHANNELS.has(channel)))]
    : [];
  const subject = clean(body?.subject, 160);
  const title = clean(body?.title, 120);
  const text = typeof body?.body === 'string' ? body.body.trim() : '';
  const ctaLabel = clean(body?.ctaLabel, 60) || 'Open Ìdíléwa';
  const ctaUrl = validateCtaUrl(body?.ctaUrl);
  const pushUrl = clean(body?.pushUrl, 500) || '/';
  if (!template) throw Object.assign(new Error('Choose a broadcast template.'), { statusCode: 400 });
  if (!audience) throw Object.assign(new Error('Choose an audience.'), { statusCode: 400 });
  if (!channels.length) throw Object.assign(new Error('Choose email, phone alerts, or both.'), { statusCode: 400 });
  if (!subject) throw Object.assign(new Error('Add a subject line.'), { statusCode: 400 });
  if (!title) throw Object.assign(new Error('Add a headline.'), { statusCode: 400 });
  if (!text || text.length > 4000) {
    throw Object.assign(new Error('Write a message of 4,000 characters or fewer.'), { statusCode: 400 });
  }
  if (!pushUrl.startsWith('/') || pushUrl.startsWith('//')) {
    throw Object.assign(new Error('Choose a valid in-app destination for phone alerts.'), { statusCode: 400 });
  }
  return { template, audience, channels, subject, title, body: text, ctaLabel, ctaUrl, pushUrl };
}

async function readPushChannel() {
  const endpoint = process.env.BROADCAST_CONFIG_URL
    || 'https://idilewa.com/api/guardian/broadcast?action=config';
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) return { configured: false, provider: 'unknown' };
    return {
      configured: data.configured === true,
      provider: data.firebase ? 'firebase' : data.publicKey ? 'webpush' : 'missing',
    };
  } catch {
    return { configured: false, provider: 'unknown' };
  }
}

export async function getBroadcastOverview() {
  const [people, emails, phones, pushDevices, sent, parents, tutors, learners, adults, recent] = await Promise.all([
    countRows('profiles'),
    countRows('profiles', 'email=not.is.null'),
    countRows('profiles', 'phone=not.is.null'),
    countRows('family_task_push_subscriptions'),
    countRows('broadcast_messages', 'status=in.(sent,partial)'),
    countRows('profiles', 'role=eq.parent'),
    countRows('profiles', 'role=eq.educator'),
    countRows('profiles', 'role=in.(child,adult)'),
    countRows('profiles', 'role=eq.adult'),
    selectRows(
      'broadcast_messages',
      'select=id,created_at,sent_at,template,audience,channels,subject,title,status,email_recipients,push_recipients,email_sent,push_sent,failure_reason&order=created_at.desc&limit=20',
    ),
  ]);
  const pushChannel = await readPushChannel();
  return {
    generatedAt: new Date().toISOString(),
    stats: {
      people,
      emails,
      phones,
      pushDevices,
      sent,
      audiences: { all: people, parents, tutors, learners, adults },
    },
    recent: recent || [],
    channels: {
      email: Boolean(process.env.BROADCAST_DISPATCH_SECRET),
      push: pushChannel.configured,
      pushProvider: pushChannel.provider,
    },
  };
}

async function dispatchToSite(payload) {
  const secret = process.env.BROADCAST_DISPATCH_SECRET;
  if (!secret || secret.length < 32) {
    throw Object.assign(new Error('Broadcast delivery is not configured yet.'), { statusCode: 503 });
  }
  const endpoint = process.env.BROADCAST_DISPATCH_URL
    || 'https://idilewa.com/api/guardian/broadcast?action=dispatch';
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(14_000),
    });
  } catch (error) {
    throw Object.assign(new Error('The delivery service could not be reached.'), { statusCode: 502, cause: error });
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(result?.error || 'The delivery service refused the broadcast.'), { statusCode: 502 });
  }
  return result;
}

export async function sendBroadcast(admin, body) {
  const input = validateBroadcastInput(body);
  const rendered = renderBroadcastEmail({
    template: input.template,
    subject: input.subject,
    title: input.title,
    body: input.body,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
  });
  const [record] = await insertRow('broadcast_messages', {
    created_by: admin.user_id,
    template: input.template,
    audience: input.audience,
    channels: input.channels,
    subject: input.subject,
    title: input.title,
    body: input.body,
    cta_label: input.ctaLabel,
    cta_url: input.ctaUrl,
    status: 'sending',
    metadata: { pushUrl: input.pushUrl },
  });
  if (!record?.id) throw Object.assign(new Error('The broadcast could not be recorded.'), { statusCode: 503 });

  try {
    const delivery = await dispatchToSite({
      subject: input.subject,
      title: input.title,
      body: input.body,
      html: rendered.html,
      text: rendered.text,
      audience: input.audience,
      channels: input.channels,
      ctaUrl: input.ctaUrl,
      pushUrl: input.pushUrl,
    });
    const partial = Number(delivery.emailFailed) > 0
      || Number(delivery.pushFailed) > 0
      || (delivery.pushRecipients && delivery.pushSent < delivery.pushDevices);
    const status = partial ? 'partial' : 'sent';
    await updateRows('broadcast_messages', `id=eq.${record.id}`, {
      status,
      email_recipients: Number(delivery.emailRecipients) || 0,
      push_recipients: Number(delivery.pushRecipients) || 0,
      email_sent: Number(delivery.emailSent) || 0,
      push_sent: Number(delivery.pushSent) || 0,
      ...(partial ? { failure_reason: 'Some messages could not be delivered. Check the delivery counts.' } : {}),
      sent_at: new Date().toISOString(),
    });
    return {
      message: status === 'sent'
        ? 'Broadcast sent.'
        : 'Broadcast sent, but some phone alerts did not reach a device.',
      status,
      delivery,
      id: record.id,
    };
  } catch (error) {
    await updateRows('broadcast_messages', `id=eq.${record.id}`, {
      status: 'failed',
      failure_reason: String(error.message || 'Delivery failed.').slice(0, 1000),
    }).catch(() => {});
    throw error;
  }
}
