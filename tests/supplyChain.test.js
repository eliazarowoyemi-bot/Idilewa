import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(repoRoot, path), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const ci = read('.github/workflows/deploy.yml');
const dependabot = read('.github/dependabot.yml');
const vercel = JSON.parse(read('vercel.json'));

test('every dependency is pinned by a committed lockfile', () => {
  assert.equal(lock.lockfileVersion >= 3, true, 'the lockfile must be modern');
  const declared = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const name of Object.keys(declared)) {
    const locked = lock.packages?.[`node_modules/${name}`];
    assert.ok(locked?.version, `${name} is missing from the lockfile`);
    assert.match(locked.resolved || '', /^https:\/\/registry\.npmjs\.org\//, `${name} must come from the public registry`);
  }
});

test('the build toolchain is the version that closes the known advisories', () => {
  // Vite <= 6.4.5 carries the critical dev-server path traversal and
  // launch-editor advisories; the esbuild dev-server advisory rides along.
  const lockedVite = lock.packages?.['node_modules/vite']?.version || '';
  const major = Number(lockedVite.split('.')[0]);
  assert.ok(major >= 8, `vite is ${lockedVite}; the fixed line starts at 8.x`);
  assert.match(pkg.devDependencies.vite, /\^8\./);
});

test('the project refuses to install packages that run arbitrary install scripts', () => {
  const scripts = pkg.scripts || {};
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish']) {
    assert.equal(scripts[hook], undefined, `${hook} runs unreviewed code on every install`);
  }
});

test('the toolchain version is pinned so builds are reproducible', () => {
  assert.ok(pkg.engines?.node, 'engines.node must be declared');
  assert.match(pkg.engines.node, />=20\.19\.0/);
  assert.match(pkg.packageManager, /^npm@\d+\.\d+\.\d+$/);
});

test('CI blocks a vulnerable dependency tree and keeps itself current', () => {
  assert.match(ci, /run: npm ci/, 'installs must use the lockfile');
  assert.match(ci, /npm audit --audit-level=high/, 'high and critical advisories must fail the build');
  assert.match(ci, /npm test/);
  assert.match(ci, /npm run build/);
  assert.match(dependabot, /package-ecosystem: npm/);
  assert.match(dependabot, /package-ecosystem: github-actions/);
});

test('signed-in pages are never left in a browser cache or the back button', () => {
  const privatePages = [
    '/educator-portal', '/learner-portal', '/tutor-workspace',
    '/lesson-recordings', '/learner-login',
  ];
  for (const page of privatePages) {
    const block = vercel.headers.find((entry) => entry.source === page);
    assert.ok(block, `${page} needs its own header block`);
    const cache = block.headers.find((h) => h.key === 'Cache-Control');
    assert.match(cache?.value || '', /no-store/, `${page} must not be cached`);
  }
});

test('the shipped bundle carries no source maps for a visitor to read', () => {
  const dist = join(repoRoot, 'dist');
  if (!existsSync(dist)) return; // checked after a build
  const maps = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.map')) maps.push(full.replace(repoRoot, ''));
    }
  };
  walk(dist);
  assert.deepEqual(maps, [], 'source maps expose the original source to anyone');
  assert.equal(/sourcemap\s*:\s*true/.test(read('vite.config.js')), false);
});

test('images resist the mobile save sheet but the page never claims to block screenshots', () => {
  const css = read('design-system.css');
  assert.match(css, /-webkit-touch-callout:\s*none/);
  assert.match(css, /-webkit-user-drag:\s*none/);
  // Blocking selection or scrolling to "protect" content breaks real users.
  assert.equal(/user-select:\s*none;\s*\/\*\s*site/.test(css), false);
});
