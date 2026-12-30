import { createSign } from 'node:crypto';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const SITE_ORIGIN = 'https://idilewa.com';

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;

function readServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          client_email: String(parsed.client_email),
          private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
          project_id: String(parsed.project_id || process.env.FIREBASE_PROJECT_ID || ''),
        };
      }
    } catch {
      // Fall through to the individual values below.
    }
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (!clientEmail || !privateKey) return null;
  return {
    client_email: clientEmail,
    private_key: privateKey.replace(/\\n/g, '\n'),
    project_id: process.env.FIREBASE_PROJECT_ID?.trim() || '',
  };
}

function publicConfigValues() {
  return {
    apiKey: process.env.FIREBASE_API_KEY?.trim() || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN?.trim() || '',
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
    appId: process.env.FIREBASE_APP_ID?.trim() || '',
    vapidKey: process.env.FIREBASE_VAPID_KEY?.trim() || '',
  };
}

export function firebaseWebConfig() {
  const config = publicConfigValues();
  return config.apiKey && config.projectId && config.messagingSenderId && config.appId && config.vapidKey
    ? config
    : null;
}

export function firebaseConfigured() {
  return Boolean(readServiceAccount() && firebaseWebConfig());
}

export async function firebaseDiagnostics() {
  const config = publicConfigValues();
  const account = readServiceAccount();
  const missing = [];
  for (const key of ['apiKey', 'projectId', 'messagingSenderId', 'appId', 'vapidKey']) {
    if (!config[key]) missing.push(key);
  }
  if (!account) missing.push('serviceAccount');
  let oauth = 'skipped';
  if (account) {
    try {
      await accessTokenFor(account);
      oauth = 'ok';
    } catch {
      oauth = 'failed';
    }
  }
  return {
    configured: Boolean(config && account && !missing.length),
    serviceAccount: Boolean(account),
    oauth,
    missing,
  };
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

async function accessTokenFor(account) {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiresAt - 60_000) return cachedAccessToken;
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email,
    scope: FCM_SCOPE,
    aud: TOKEN_ENDPOINT,
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(account.private_key, 'base64url')}`;
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.access_token) {
    throw Object.assign(new Error('Firebase push authentication failed.'), { statusCode: response.status || 502 });
  }
  cachedAccessToken = result.access_token;
  cachedAccessTokenExpiresAt = Date.now() + Math.max(60, Number(result.expires_in) || 3600) * 1000;
  return cachedAccessToken;
}

export function buildFcmMessage(token, payload = {}) {
  const url = new URL(payload.url || '/', SITE_ORIGIN).href;
  const title = String(payload.title || 'Ìdíléwa').slice(0, 120);
  const body = String(payload.body || '').slice(0, 240);
  return {
    message: {
      token,
      notification: { title, body },
      data: {
        id: String(payload.id || ''),
        title,
        body,
        url,
        category: String(payload.category || 'broadcast'),
        sound: String(payload.sound || 'chime'),
      },
      webpush: {
        headers: { Urgency: 'normal', TTL: '86400' },
        notification: {
          icon: '/assets/favicon.svg',
          badge: '/assets/favicon.svg',
          tag: String(payload.id || 'idilewa'),
        },
        fcm_options: { link: url },
      },
    },
  };
}

export async function sendFirebasePush(token, payload) {
  const account = readServiceAccount();
  const config = firebaseWebConfig();
  if (!account || !config) {
    throw Object.assign(new Error('Firebase push is not configured.'), { statusCode: 503 });
  }
  const accessToken = await accessTokenFor(account);
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id || config.projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildFcmMessage(token, payload)),
      signal: AbortSignal.timeout(10_000),
    },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const code = result?.error?.details?.find((detail) => detail?.errorCode)?.errorCode
      || result?.error?.status
      || '';
    const statusCode = response.status === 400 && code === 'UNREGISTERED' ? 404 : response.status;
    throw Object.assign(new Error(result?.error?.message || 'Firebase push was refused.'), {
      statusCode,
      fcmCode: code,
    });
  }
  return result;
}
