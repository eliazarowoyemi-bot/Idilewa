import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(repoRoot, path), 'utf8');
const vercel = JSON.parse(read('vercel.json'));

function headerValue(source, key) {
  const block = (vercel.headers || []).find((entry) => entry.source === source);
  return block?.headers.find((header) => header.key.toLowerCase() === key.toLowerCase())?.value || '';
}

test('the browser asks Idilewa for a signature through one small public route', () => {
  const rewrites = new Map((vercel.rewrites || []).map(({ source, destination }) => [source, destination]));
  assert.equal(rewrites.get('/api/zoom/session'), '/api/dashboard/zoom');
  assert.equal(rewrites.get('/api/zoom/webhook'), '/api/payments/webhook?provider=zoom');
  const router = read('api/dashboard/[...path].js');
  assert.match(router, /import zoomSessionHandler from '\.\.\/\.\.\/src\/server\/zoomSessionHandler\.js'/);
  assert.match(router, /zoom: zoomSessionHandler/, 'the route rides the existing dashboard function');
});

test('the readiness probe answers with booleans and never with a secret', async () => {
  const rewrites = new Map((JSON.parse(read('vercel.json')).rewrites || []).map(({ source, destination }) => [source, destination]));
  assert.equal(rewrites.get('/api/zoom/ready'), '/api/dashboard/zoom-ready');

  const { resolveRoute } = await import('../api/dashboard/[...path].js');
  assert.equal(resolveRoute({ url: '/api/dashboard/zoom-ready' }), 'zoom-ready');

  const { zoomReadiness } = await import('../src/server/zoomReadiness.js');
  const env = {
    ZOOM_ACCOUNT_ID: 'account-id',
    ZOOM_CLIENT_ID: 'client-id',
    ZOOM_CLIENT_SECRET: 'client-secret',
    ZOOM_MEETING_SDK_KEY: 'client-id',
    ZOOM_MEETING_SDK_SECRET: 'sdk-secret',
    ZOOM_WEBHOOK_SECRET_TOKEN: 'webhook-secret',
    ZOOM_OBSERVER_SECRET: 'o'.repeat(40),
  };
  const report = zoomReadiness(env);
  assert.deepEqual(Object.keys(report).sort(), [
    'cloudRecording', 'meetingApi', 'meetingRoom', 'sdkKeyIsOAuthClientId', 'sdkVersion', 'watchLinks', 'webhookSigning',
  ]);
  assert.equal(report.meetingApi, true);
  assert.equal(report.webhookSigning, true, 'the token name Zoom shows is accepted');
  assert.equal(report.watchLinks, true);
  assert.equal(report.sdkKeyIsOAuthClientId, true, 'the borrowed client id is named');

  const serialised = JSON.stringify(report);
  for (const secret of ['account-id', 'client-id', 'client-secret', 'sdk-secret', 'webhook-secret', 'o'.repeat(40)]) {
    assert.equal(serialised.includes(secret), false, 'no value leaves the server');
  }
});

test('the meeting route rides the existing function instead of adding one', async () => {
  const { resolveRoute } = await import('../api/dashboard/[...path].js');
  assert.equal(resolveRoute({ url: '/api/dashboard/zoom' }), 'zoom');
  // The public URL collapses onto one segment, which is all the catch-all matches.
  const files = read('vercel.json').matchAll(/"source": "\/api\/zoom\/([a-z]+)"/g);
  for (const [, action] of files) {
    assert.ok(['session', 'webhook', 'ready', 'control'].includes(action), `${action} is a known Zoom URL`);
  }
});

test('the content security policy allows the meeting and nothing wider', () => {
  const csp = headerValue('/(.*)', 'Content-Security-Policy');
  assert.match(csp, /script-src [^;]*https:\/\/source\.zoom\.us/, 'the SDK bundle is allowed to load');
  assert.match(csp, /style-src [^;]*https:\/\/source\.zoom\.us/, 'the SDK stylesheet is allowed to load');
  assert.match(csp, /connect-src [^;]*https:\/\/\*\.zoom\.us/, 'the meeting connects to Zoom');
  assert.match(csp, /connect-src [^;]*wss:\/\/\*\.zoom\.us/, 'and keeps a socket open to it');
  assert.match(csp, /frame-src [^;]*https:\/\/\*\.zoom\.us/);
  // Everything else stays closed: no bare wildcard script source.
  const scriptSrc = csp.split(';').find((part) => part.trim().startsWith('script-src'));
  assert.equal(/\s\*(;|\s|$)/.test(scriptSrc), false);
  assert.match(headerValue('/(.*)', 'Permissions-Policy'), /camera=\(self\)/);
  assert.match(headerValue('/(.*)', 'Permissions-Policy'), /microphone=\(self\)/);
});

test('the recording notice table is service-role only', () => {
  const migration = read('supabase/migrations/20270101120000_lesson_recording_notices.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.lesson_recording_notices/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /REVOKE ALL ON public\.lesson_recording_notices FROM anon, authenticated/);
  assert.match(migration, /GRANT ALL ON public\.lesson_recording_notices TO service_role/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS lesson_recording_notices_unique_idx/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS admin_notified_at/);
});

test('the safeguarding desk is a page of idilewa.com, behind the admin_users list', () => {
  const page = read('safeguarding.html');
  assert.match(page, /src="\.\/src\/safeguardingConsole\.js"/);
  assert.match(read('src/standaloneAppRoutes.js'), /'safeguarding',/);

  const access = read('src/server/safeguardingAccess.js');
  assert.match(access, /admin_users/, 'the list is the only source of truth');
  assert.doesNotMatch(access, /'finance'/, 'finance has no business in a child lesson');

  const monitor = read('src/server/safeguardingMonitor.js');
  assert.match(monitor, /observerRoomUrl\(/, 'the desk mints a signed watch link');
  assert.match(monitor, /familyUrl: `\$\{PUBLIC_ORIGIN\}\/lesson-room\?room=/, 'and names the link the family already holds');
  assert.match(monitor, /lesson_recording_notices/, 'and reads the recording trail');
  assert.match(monitor, /admin_audit_log/, 'and writes down who watched');

  const adminApp = read('admin/src/main.jsx');
  assert.doesNotMatch(adminApp, /function Safeguarding\(/, 'the console no longer keeps a copy');
  assert.doesNotMatch(read('admin/api/[...path].js'), /monitor/);
});

test('the admin console keeps no claim on the safeguarding desk', async () => {
  const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');
  assert.doesNotMatch(readme, /## Safeguarding \(Phase 6\)/, 'the desk lives on idilewa.com');
  assert.doesNotMatch(readme, /\/api\/monitor/);
  assert.match(readme, /Confirm the deploy, do not assume it/, 'a stale console build is still named as the failure mode');

  const adminConfig = JSON.parse(read('admin/vercel.json'));
  assert.equal(adminConfig.rewrites, undefined, 'the catch-all serves /api/*; a health rewrite would swallow it');
});

test('one observer secret, one signer', () => {
  const observer = read('src/server/zoomObserver.js');
  assert.match(observer, /ZOOM_OBSERVER_SECRET/);
  assert.match(observer, /export function observerRoomUrl/, 'the link is built in one place');
  assert.match(read('src/server/zoomAdminNotices.js'), /export \{ OBSERVER_LABEL, observerRoomUrl \}/, 'the email borrows it');
});
