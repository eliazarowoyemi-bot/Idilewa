// Supabase Edge Function: auth-activity
//
// Sends a branded Idilewa account activity email through Brevo when the app
// reports a sign-up, sign-in, sign-out or password-reset event.
//
// Secrets (Supabase Dashboard -> Edge Functions -> Secrets):
//   IDILEWA_BREVO         Brevo API key (the older BREVO_SECRET_API name also works)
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

const SUPPORT_EMAIL = 'idilewa2026@gmail.com';
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const ACTIVITY_COPY: Record<ActivityEvent, { subject: string; heading: string; message: string; ctaLabel: string }> = {
  'sign-in': {
    subject: 'A sign-in to your Idilewa account',
    heading: 'You signed in to Idilewa',
    message: 'Your Idilewa account was just signed in to. If this was you, no action is needed.',
    ctaLabel: 'Open Idilewa',
  },
  'sign-out': {
    subject: 'You signed out of Idilewa',
    heading: 'You signed out of Idilewa',
    message: 'Your Idilewa account was just signed out of on this device.',
    ctaLabel: 'Open Idilewa',
  },
  'sign-up': {
    subject: 'Your Idilewa account was created',
    heading: 'You created an Idilewa account',
    message: 'Your Idilewa account was just created. If this was you, no action is needed.',
    ctaLabel: 'Start learning',
  },
  'password-reset': {
    subject: 'Your Idilewa password was updated',
    heading: 'Your password was updated',
    message: 'Your Idilewa account password was just updated. If this was you, no action is needed.',
    ctaLabel: 'Sign in to Idilewa',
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

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return timestamp;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, `
    + `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

// Mirrors src/server/emailShell.js on the Vercel side. A light card with a
// brand header, one detail row, one button and a footer. The document is
// locked to light mode so Gmail dark mode does not flatten the design.
function createActivityEmail(event: ActivityEvent, timestamp: string) {
  const copy = ACTIVITY_COPY[event];
  const timeLabel = escapeHtml(formatTime(timestamp));
  const iso = escapeHtml(timestamp);
  const heading = escapeHtml(copy.heading);
  const message = escapeHtml(copy.message);
  const ctaLabel = escapeHtml(copy.ctaLabel);
  const site = escapeHtml(DEFAULT_ORIGIN);
  const support = escapeHtml(SUPPORT_EMAIL);

  return {
    subject: copy.subject,
    text: `${copy.heading}\n\n${copy.message}\n\nWhen: ${formatTime(timestamp)} (${timestamp})\n\nIf this was not you, change your password on the Idilewa sign-in page (${DEFAULT_ORIGIN}) and contact support (${SUPPORT_EMAIL}).\n\nThe Idilewa team · Keep your language close.`,
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <title>${heading}</title>
  </head>
  <body style="margin:0;padding:0;background:#F1F5F1;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${heading}. ${message}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F1F5F1" style="background:#F1F5F1;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
            <tr>
              <td style="padding:0 0 12px;font:700 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#0E7C4A;">Account activity</td>
            </tr>
            <tr>
              <td>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1px solid #E1EBE3;border-radius:18px;">
                  <tr>
                    <td bgcolor="#0E4D34" style="background:#0E4D34;padding:22px 28px;border-radius:17px 17px 0 0;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="padding-right:12px;"><img src="${site}/assets/idilewa-mark.png" width="40" height="40" alt="Idilewa" style="display:block;width:40px;height:40px;border:0;border-radius:10px;"></td>
                          <td>
                            <div style="font:800 20px/1.1 Arial,Helvetica,sans-serif;color:#FFFFFF;letter-spacing:-0.3px;">Ìdíléwa</div>
                            <div style="padding-top:5px;font:600 11px/1.2 Arial,Helvetica,sans-serif;color:#CFE6D8;letter-spacing:0.6px;">Our Language. Our Future.</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:30px 28px 6px;">
                      <h1 style="margin:0 0 12px;font:800 24px/1.3 Arial,Helvetica,sans-serif;color:#173F32;letter-spacing:-0.4px;">${heading}</h1>
                      <p style="margin:0 0 22px;font:400 16px/1.6 Arial,Helvetica,sans-serif;color:#475569;">${message}</p>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F7FAF7;border:1px solid #E1EBE3;border-radius:12px;">
                        <tr>
                          <td style="padding:14px 16px;">
                            <div style="font:700 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#64748B;">When</div>
                            <div style="padding-top:4px;font:700 15px/1.45 Arial,Helvetica,sans-serif;color:#173F32;">${timeLabel}</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:22px 28px 30px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td bgcolor="#0E4D34" style="background:#0E4D34;border-radius:999px;">
                            <a href="${site}" style="display:inline-block;padding:14px 26px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#FFFFFF;text-decoration:none;border-radius:999px;">${ctaLabel}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 4px 0;font:400 13px/1.65 Arial,Helvetica,sans-serif;color:#64748B;">
                If this was not you, change your password on the <a href="${site}" style="color:#0E4D34;font-weight:700;text-decoration:underline;">Idilewa sign-in page</a> and <a href="mailto:${support}" style="color:#0E4D34;font-weight:700;text-decoration:underline;">contact support</a>.
              </td>
            </tr>
            <tr>
              <td style="padding:16px 4px 0;font:400 12px/1.7 Arial,Helvetica,sans-serif;color:#94A3B8;">
                You received this email because of activity on your Idilewa account.<br>
                <a href="${site}/?view=privacy" style="color:#64748B;text-decoration:underline;">Privacy</a> ·
                <a href="mailto:${support}" style="color:#64748B;text-decoration:underline;">Support</a> ·
                Ìdíléwa, Keep your language close.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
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
  // IDILEWA_BREVO is the one key name. The older Supabase secret names stay as
  // a fallback until IDILEWA_BREVO is added to this project's secrets.
  const apiKey = (Deno.env.get('IDILEWA_BREVO') || Deno.env.get('BREVO_SECRET_API') || Deno.env.get('BREVO_API_KEY') || '').trim();
  if (!apiKey) throw new Error('Brevo email is not configured: IDILEWA_BREVO is missing.');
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
      // Print the whole body Brevo sent back so the cause is visible in the log.
      const detail = await brevoResponse.text().catch(() => '');
      console.error(`[auth-activity] Brevo returned ${brevoResponse.status}. Response body: ${detail.slice(0, 2000)}`);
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
