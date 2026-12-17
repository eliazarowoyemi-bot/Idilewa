import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { resolveRoute } from '../api/dashboard/[...path].js';

const root = fileURLToPath(new URL('..', import.meta.url));

async function countFunctions(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  let total = 0;
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) total += await countFunctions(path);
    else if (entry.name.endsWith('.js')) total += 1;
  }
  return total;
}

test('the deployment stays inside the twelve-function Hobby limit', async () => {
  const total = await countFunctions(join(root, 'api'));
  assert.ok(total <= 12, `api/ holds ${total} serverless functions; Vercel Hobby allows 12`);
});

test('marketplace and verification URLs are rewritten onto the dashboard function', async () => {
  const config = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
  const rewrites = new Map(config.rewrites.map((rule) => [rule.source, rule.destination]));
  assert.equal(rewrites.get('/api/marketplace/:path*'), '/api/dashboard/marketplace/:path*');
  assert.equal(rewrites.get('/api/verification/:path*'), '/api/dashboard/verification/:path*');
});

test('the dashboard function routes both the rewritten and the direct path', () => {
  assert.equal(resolveRoute({ url: '/api/marketplace/tutors' }), 'marketplace/tutors');
  assert.equal(resolveRoute({ url: '/api/verification/status' }), 'verification/status');
  assert.equal(resolveRoute({ url: '/api/verification/upload-url' }), 'verification/upload-url');
  assert.equal(resolveRoute({ url: '/api/dashboard/parent' }), 'parent');
  assert.equal(resolveRoute({ url: '/api/dashboard/marketplace/tutors' }), 'marketplace/tutors');
  assert.equal(resolveRoute({ url: '/api/dashboard/verification/fee-confirm' }), 'verification/fee-confirm');
  assert.equal(resolveRoute({ url: '/api/dashboard/nope' }), 'nope');
});
