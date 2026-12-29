const CLIENT_ID = process.env.GOOGLE_OAUTH_CLIENT_ID
  || '73191114288-nrrs9l5no0rck0idh15mql9smeib73or.apps.googleusercontent.com';
const REDIRECT_URI = process.env.GOOGLE_OAUTH_REDIRECT_URI
  || 'https://jimiykxrjetomvpeoaeu.supabase.co/auth/v1/callback';
const EXPECTED_APP_NAME = 'idilewa';

const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
url.search = new URLSearchParams({
  client_id: CLIENT_ID,
  redirect_uri: REDIRECT_URI,
  response_type: 'code',
  scope: 'email profile',
  state: 'idilewa-branding-check',
}).toString();

let html = '';
try {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      Accept: 'text/html',
      'User-Agent': 'Mozilla/5.0 (compatible; IdilewaBrandingCheck/1.0)',
    },
    signal: AbortSignal.timeout(20_000),
  });
  html = await response.text();
} catch (error) {
  console.error(`Could not reach Google's OAuth consent page: ${error.message}`);
  process.exit(2);
}

const match = html.match(/App name:\s*([^<]+)/i);
const appName = match?.[1]?.trim() || '';
const normalized = appName.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

console.log(`Google OAuth app name: ${appName || '(not found)'}`);
if (normalized === EXPECTED_APP_NAME) {
  console.log('PASS: Google sign-in shows Idilewa.');
  process.exit(0);
}

console.error('FAIL: Google sign-in does not show Idilewa.');
console.error('Set OAuth consent screen -> Branding -> App name to "Idilewa" in the Google Cloud project that owns this client.');
console.error('Runbook: docs/google-oauth-branding.md');
process.exit(1);
