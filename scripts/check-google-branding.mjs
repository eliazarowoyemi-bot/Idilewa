#!/usr/bin/env node
/**
 * Check the name Google shows on the sign-in screen for the Idilewa OAuth client.
 *
 * Usage:
 *   npm run check:google-branding
 *   GOOGLE_CLIENT_ID=... node scripts/check-google-branding.mjs
 *
 * Exit code 0 only when Google shows "Idilewa".
 */
const clientId =
  process.env.GOOGLE_CLIENT_ID ||
  '73191114288-nrrs9l5no0rck0idh15mql9smeib73or.apps.googleusercontent.com';
const redirectUri =
  process.env.GOOGLE_REDIRECT_URI ||
  'https://jimiykxrjetomvpeoaeu.supabase.co/auth/v1/callback';

const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
url.searchParams.set('client_id', clientId);
url.searchParams.set('redirect_uri', redirectUri);
url.searchParams.set('response_type', 'code');
url.searchParams.set('scope', 'openid email');
url.searchParams.set('prompt', 'consent');

let appName = '';
let status = 0;
try {
  const response = await fetch(url, { redirect: 'follow' });
  status = response.status;
  const html = await response.text();
  const match = html.match(/data-app-name="([^"]*)"/);
  appName = match ? match[1] : '';
} catch (error) {
  console.error(`Google branding check failed: ${error instanceof Error ? error.message : 'request failed'}`);
  process.exit(1);
}

console.log(`Google OAuth app name: ${appName || '(not found)'}`);
if (appName.toLowerCase() === 'idilewa') {
  console.log('PASS: Google sign-in shows Idilewa.');
  process.exit(0);
}
console.log('FAIL: Google sign-in does not show Idilewa.');
process.exit(1);
