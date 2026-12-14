import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

const functionSource = await readFile(
  new URL('../supabase/functions/auth-activity/index.ts', import.meta.url),
  'utf8',
);
const clientSource = await readFile(
  new URL('../src/supabaseClient.js', import.meta.url),
  'utf8',
);
const configSource = await readFile(
  new URL('../supabase/config.toml', import.meta.url),
  'utf8',
);

test('auth-activity edge function sends Brevo mail for the four account events', () => {
  assert.match(functionSource, /Deno\.serve/);
  for (const event of ['sign-up', 'sign-in', 'sign-out', 'password-reset']) {
    assert.match(functionSource, new RegExp(`'${event}':`));
  }
  assert.match(functionSource, /Deno\.env\.get\('IDILEWA_BREVO'\)/);
  assert.doesNotMatch(functionSource, /BREVO_SECRET_API|BREVO_API_KEY/);
  assert.match(functionSource, /https:\/\/api\.brevo\.com\/v3\/smtp\/email/);
  assert.match(functionSource, /'api-key': apiKey/);
  assert.match(functionSource, /\/auth\/v1\/user/);
  assert.match(configSource, /\[functions\.auth-activity\]\s*verify_jwt = true/);
});

test('account activity emails use the edge function with a Vercel fallback', () => {
  assert.match(clientSource, /\/functions\/v1\/auth-activity/);
  assert.match(clientSource, /apikey: supabaseAnonKey/);
  assert.match(clientSource, /await postAuthActivity\('sign-out', sessionData\.session\.access_token\)/);
  assert.match(clientSource, /fetch\('\/api\/auth\/welcome\?action=activity'/);
  assert.match(clientSource, /export async function sendAuthActivityEmail\(event\)/);
});
