import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const script = await readFile(new URL('../scripts/check-google-oauth-branding.mjs', import.meta.url), 'utf8');
const runbook = await readFile(new URL('../docs/google-oauth-branding.md', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('the Google branding check targets the live OAuth client', () => {
  assert.match(script, /73191114288-nrrs9l5no0rck0idh15mql9smeib73or\.apps\.googleusercontent\.com/);
  assert.match(script, /App name:/);
  assert.match(script, /docs\/google-oauth-branding\.md/);
  assert.equal(pkg.scripts['check:google-branding'], 'node scripts/check-google-oauth-branding.mjs');
});

test('the runbook names the Google Cloud setting and the branded domain option', () => {
  assert.match(runbook, /OAuth consent screen/);
  assert.match(runbook, /App name/);
  assert.match(runbook, /Idilewa/);
  assert.match(runbook, /idilewa\.com/);
  assert.match(runbook, /auth\.idilewa\.com/);
});
