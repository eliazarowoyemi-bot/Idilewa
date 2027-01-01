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

test('the meeting route rides the existing function instead of adding one', async () => {
  const { resolveRoute } = await import('../api/dashboard/[...path].js');
  assert.equal(resolveRoute({ url: '/api/dashboard/zoom' }), 'zoom');
  // The public URL collapses onto one segment, which is all the catch-all matches.
  const files = read('vercel.json').matchAll(/"source": "\/api\/zoom\/([a-z]+)"/g);
  for (const [, action] of files) {
    assert.ok(['session', 'webhook'].includes(action), `${action} is a known Zoom URL`);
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

test('the admin console has a safeguarding surface behind its own roles', () => {
  const api = read('admin/api/[...path].js');
  assert.match(api, /path === 'monitor'/, 'the monitor route exists');
  assert.match(api, /authenticate\(req, \['super_admin', 'operations', 'safeguarding', 'auditor'\]\)/);
  const page = read('admin/src/main.jsx');
  assert.match(page, /id: 'safeguarding'/);
  assert.match(page, /<Safeguarding role=\{admin\.role\} \/>/);
  assert.match(page, /Monitor lesson/);
  assert.match(page, /Recording notices/);
  assert.match(page, /Copy family link/, 'the child\'s own link is one press away for support');
  const server = read('admin/server/monitor.js');
  assert.match(server, /observerRoomUrl\(/, 'the console mints a signed observer link');
  assert.match(server, /familyUrl: `\$\{PUBLIC_ORIGIN\}\/lesson-room\?room=/, 'and names the link the family already holds');
  assert.match(server, /lesson_recording_notices/, 'and reads the recording trail');
});

test('the admin console documents its own safeguarding surface', async () => {
  const readme = await readFile(new URL('../admin/README.md', import.meta.url), 'utf8');
  assert.match(readme, /## Safeguarding \(Phase 6\)/);
  assert.match(readme, /\| `GET \/api\/monitor` \|/, 'the route is in the API table');
  assert.match(readme, /`ZOOM_OBSERVER_SECRET` must be the same/, 'both deployments are told to share the key');
  assert.match(readme, /Confirm the deploy, do not assume it/, 'a stale console build is named as the failure mode');

  const adminConfig = JSON.parse(read('admin/vercel.json'));
  assert.equal(adminConfig.rewrites, undefined, 'the catch-all serves /api/*; a health rewrite would swallow it');
});

test('both deployments read the same observer secret', () => {
  assert.match(read('src/server/zoomObserver.js'), /ZOOM_OBSERVER_SECRET/);
  assert.match(read('admin/server/zoomObserver.js'), /ZOOM_OBSERVER_SECRET/);
  // The observer email is sent by the public deployment, the button by the console.
  assert.match(read('src/server/zoomAdminNotices.js'), /observerRoomUrl\(/);
});
