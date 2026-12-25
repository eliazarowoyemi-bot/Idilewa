import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const vercelConfig = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const viteConfig = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');

test('the retired standalone learner dashboard is gone and redirects to the live portal', async () => {
  const legacyPage = new URL('../Idilewa_Standalone_Learner_Dashboard_V3.html', import.meta.url);
  await assert.rejects(access(legacyPage), { code: 'ENOENT' });
  assert.doesNotMatch(viteConfig, /Idilewa_Standalone_Learner_Dashboard_V3/);

  for (const source of ['/Idilewa_Standalone_Learner_Dashboard_V3.html', '/Idilewa_Standalone_Learner_Dashboard_V3']) {
    const redirect = vercelConfig.redirects.find((rule) => rule.source === source);
    assert.ok(redirect, `${source} should redirect instead of 404`);
    assert.equal(redirect.destination, '/learner-portal.html');
    assert.equal(redirect.permanent, true);
  }
});
