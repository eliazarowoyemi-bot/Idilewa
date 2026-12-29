import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);

async function read(path) {
  return readFile(new URL(path, root), 'utf8');
}

test('the public build has no admin console route or link', async () => {
  const [index, app, vite, vercel, routes] = await Promise.all([
    read('index.html'),
    read('app.js'),
    read('vite.config.js'),
    read('vercel.json'),
    read('src/standaloneAppRoutes.js'),
  ]);
  for (const source of [index, app, vite, vercel, routes]) {
    assert.doesNotMatch(source, /idilewa-admin|admin\.idilewa\.com/);
  }
  assert.doesNotMatch(vite, /admin',?\s*$/m);
  assert.doesNotMatch(vercel, /"source": "\/admin/);
  assert.doesNotMatch(index, /href=["'][^"']*\/admin/);
});

test('the admin app cannot leak a service key into the browser bundle', async () => {
  const publicAdmin = new URL('admin/public/', root);
  const sourceDir = new URL('admin/src/', root);
  const files = await readdir(sourceDir);
  const sources = await Promise.all(files.map((file) => readFile(new URL(file, sourceDir), 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
  }
  if (existsSync(publicAdmin)) {
    const publicFiles = await readdir(publicAdmin);
    for (const file of publicFiles) {
      const content = await readFile(new URL(file, publicAdmin), 'utf8');
      assert.doesNotMatch(content, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
    }
  }
});

test('admin site is noindex and has restrictive security headers', async () => {
  const [html, robots, vercel] = await Promise.all([
    read('admin/index.html'),
    read('admin/public/robots.txt'),
    read('admin/vercel.json'),
  ]);
  assert.match(html, /noindex, nofollow, noarchive/);
  assert.match(robots, /Disallow: \//);
  assert.match(vercel, /X-Robots-Tag/);
  assert.match(vercel, /X-Frame-Options/);
  assert.match(vercel, /Permissions-Policy/);
});

test('the public dist never contains the admin server environment names', async () => {
  const dist = new URL('dist/', root);
  if (!existsSync(dist)) return;
  const assets = new URL('assets/', dist);
  if (!existsSync(assets)) return;
  const files = await readdir(assets);
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    const content = await readFile(new URL(file, assets), 'utf8');
    assert.doesNotMatch(content, /ADMIN_SESSION_SECRET|admin_audit_log|admin_users/);
  }
});
