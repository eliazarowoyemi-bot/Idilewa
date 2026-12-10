// Supabase Edge Function: auth-activity
//
// Sends a branded Idilewa account activity email through Brevo when the app
// reports a sign-up, sign-in, sign-out or password-reset event.
//
// Secrets (Supabase Dashboard -> Edge Functions -> Secrets):
//   BREVO_SECRET_API      Brevo API key (BREVO_API_KEY is also accepted)
//   BREVO_SENDER_EMAIL    Verified Brevo sender address (default: no-reply@idilewa.com)
//   BREVO_SENDER_NAME     Optional sender name (default: Idilewa)
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by the platform automatically.

const SUPPORTED_EVENTS = ['sign-up', 'sign-in', 'sign-out', 'password-reset'] as const;
type ActivityEvent = (typeof SUPPORTED_EVENTS)[number];

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_ORIGIN = 'https://idilewa.com';
const WINDOW_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 10;

const ACTIVITY_COPY: Record<ActivityEvent, { subject: string; heading: string; message: string }> = {
  'sign-in': {
    subject: 'A sign-in to your Idilewa account',
    heading: 'You signed in to Idilewa',
    message: 'Your Idilewa account was just signed in to. If this was you, no action is needed.',
  },
  'sign-out': {
    subject: 'You signed out of Idilewa',
    heading: 'You signed out of Idilewa',
    message: 'Your Idilewa account was just signed out of on this device.',
  },
  'sign-up': {
    subject: 'Your Idilewa account was created',
    heading: 'You created an Idilewa account',
    message: 'Your Idilewa account was just created. If this was you, no action is needed.',
  },
  'password-reset': {
    subject: 'Your Idilewa password was updated',
    heading: 'Your password was updated',
    message: 'Your Idilewa account password was just updated. If this was you, no action is needed.',
  },
};

// Event names from app code and from database/webhook payloads.
const EVENT_ALIASES: Record<string, ActivityEvent> = {
  'sign-up': 'sign-up',
  signup: 'sign-up',
  signed_up: 'sign-up',
  'SIGNED-UP': 'sign-up',
  'sign-in': 'sign-in',
  signin: 'sign-in',
  sign_in: 'sign-in',
  login: 'sign-in',
  'SIGNED-IN': 'sign-in',
  'sign-out': 'sign-out',
  signout: 'sign-out',
  sign_out: 'sign-out',
  logout: 'sign-out',
  'SIGNED-OUT': 'sign-out',
  'password-reset': 'password-reset',
  password_reset: 'password-reset',
};

const recentRequests = new Map<string, number[]>();

function json(body: unknown, status = 200, origin = DEFAULT_ORIGIN): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
    },
  });
}

function resolveOrigin(req: Request): string {
  const requested = req.headers.get('origin') || '';
  if (!requested) return DEFAULT_ORIGIN;
  try {
    const { hostname } = new URL(requested);
    if (hostname === 'idilewa.com' || hostname.endsWith('.idilewa.com')
      || hostname === 'localhost' || hostname === '127.0.0.1') {
      return requested;
    }
  } catch {
    // Ignore malformed origins.
  }
  return DEFAULT_ORIGIN;
}

function normalizeEvent(value: unknown): ActivityEvent | null {
  if (typeof value !== 'string') return null;
  return EVENT_ALIASES[value.trim()] || null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] as string);
}

function brandMarkup(): string {
  return `<img src="${DEFAULT_ORIGIN}/assets/idilewa-mark.png" width="40" height="40" alt="Idilewa" style="display:block;border:0;border-radius:10px">`;
}

function createActivityEmail(event: ActivityEvent, timestamp: string) {
  const copy = ACTIVITY_COPY[event];
  const time = escapeHtml(timestamp);
  return {
    subject: copy.subject,
    text: `${copy.heading}\n\n${copy.message}\n\nTime: ${timestamp}\n\nIf this wasn't you, reset your password from the Idilewa sign-in page and contact support.\n\nThe Idilewa team`,
    html: `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${copy.heading}</title></head>
  <body style="margin:0;padding:32px 14px;background:#f3f6f1;color:#20372b;font:16px/1.6 Arial,Helvetica,sans-serif">
    <main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border:1px solid #e4ebe2;border-radius:18px">
      ${brandMarkup()}
      <h1 style="margin:16px 0 12px;color:#173f32;font-size:26px">${copy.heading}</h1>
      <p style="margin:0 0 18px;color:#526358">${copy.message}</p>
      <p style="margin:0;color:#718076;font-size:13px">Time: ${time}</p>
      <p style="margin:22px 0 0;color:#718076;font-size:13px">If this wasn't you, reset your password from the Idilewa sign-in page and contact support.</p>
      <p style="margin:24px 0 0;color:#718076;font-size:13px">The Idilewa team · Keep your language close.</p>
    </main>
  </body>
</html>`,
  };
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const hits = (recentRequests.get(key) || []).filter((time) => now - time < WINDOW_MS);
  if (hits.length >= MAX_REQUESTS_PER_WINDOW) {
    recentRequests.set(key, hits);
    return true;
  }
  hits.push(now);
  recentRequests.set(key, hits);
  if (recentRequests.size > 500) {
    for (const [entryKey, entryHits] of recentRequests) {
      if (!entryHits.some((time) => now - time < WINDOW_MS)) recentRequests.delete(entryKey);
    }
  }
  return false;
}

async function readAuthenticatedEmail(req: Request): Promise<{ email: string; id: string } | null> {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  if (!match || match[1].length < 20 || match[1].length > 4096) return null;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) return null;
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${match[1]}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
  if (!EMAIL_PATTERN.test(email)) return null;
  return { email, id: typeof user?.id === 'string' ? user.id : '' };
}

async function sendBrevoEmail({ to, subject, html, text }: {
  to: string; subject: string; html: string; text: string;
}): Promise<Response> {
  const apiKey = (Deno.env.get('BREVO_SECRET_API') || Deno.env.get('BREVO_API_KEY') || '').trim();
  if (!apiKey) throw new Error('Brevo email is not configured: BREVO_SECRET_API is missing.');
  const senderEmail = (Deno.env.get('BREVO_SENDER_EMAIL') || Deno.env.get('BREVO_FROM_EMAIL') || 'no-reply@idilewa.com').trim();
  if (!EMAIL_PATTERN.test(senderEmail)) throw new Error('Brevo sender address is not valid.');
  const senderName = (Deno.env.get('BREVO_SENDER_NAME') || Deno.env.get('BREVO_FROM_NAME') || 'Idilewa').trim().slice(0, 70);

  return await fetch(BREVO_ENDPOINT, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { email: senderEmail, name: senderName },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(8000),
  });
}

Deno.serve(async (req: Request) => {
  const origin = resolveOrigin(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' } });
  if (req.method === 'GET') return json({ status: 'ok', events: SUPPORTED_EVENTS }, 200, origin);
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, origin);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Send a JSON body with an event.' }, 400, origin);
  }

  const event = normalizeEvent(payload?.event ?? payload?.type ?? payload?.action);
  if (!event) return json({ error: 'Choose a valid account activity.' }, 400, origin);

  try {
    const user = await readAuthenticatedEmail(req);
    if (!user) return json({ error: 'Sign in again before requesting an account activity email.' }, 401, origin);
    if (isRateLimited(`${event}:${user.email}`)) {
      return json({ error: 'Too many activity emails. Wait a little before trying again.' }, 429, origin);
    }

    const message = createActivityEmail(event, new Date().toISOString());
    const brevoResponse = await sendBrevoEmail({ to: user.email, ...message });
    if (!brevoResponse.ok) {
      console.error('[auth-activity] Brevo rejected the email.', { status: brevoResponse.status });
      return json({ error: 'The Idilewa account activity email could not be sent.' }, 502, origin);
    }
    return json({ message: 'Account activity email sent.', event }, 202, origin);
  } catch (error) {
    console.error('[auth-activity] Activity email failed.', {
      name: error instanceof Error ? error.name : 'UnknownError',
    });
    return json({ error: 'The Idilewa account activity email could not be sent.' }, 502, origin);
  }
});
