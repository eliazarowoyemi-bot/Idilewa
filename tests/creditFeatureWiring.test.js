import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

/**
 * Guards the claim the paywall makes: every feature listed in CREDIT_COSTS is
 * actually charged somewhere. The development centre was once advertised in the
 * plan copy while nothing in it touched the credits bridge, and no test noticed.
 */
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const SERVER_CHARGED = [
  ['ai', 'api/ai/[...path].js'],
  ['code', 'api/code/run.js'],
  ['voice', 'api/plotweaver/[...path].js'],
  ['voice', 'api/translate.js'],
];

const BROWSER_CHARGED = [
  ['games', 'src/homepageArcadeIntegration.js'],
  ['development', 'src/development-center/App.tsx'],
];

for (const [feature, path] of SERVER_CHARGED) {
  test(`${path} charges the ${feature} feature`, async () => {
    const source = await read(path);
    assert.match(source, /chargeAndRespond/, `${path} must spend a credit before doing work`);
    assert.match(source, new RegExp(`['"]${feature}['"]`), `${path} must charge the ${feature} cost`);
  });
}

for (const [feature, path] of BROWSER_CHARGED) {
  test(`${path} spends ${feature} credits from the browser`, async () => {
    const source = await read(path);
    assert.match(source, /idilewaCredits/, `${path} must reach the credits bridge`);
    assert.match(source, new RegExp(`['"]${feature}['"]`), `${path} must spend the ${feature} cost`);
  });
}

for (const entry of ['src/development-center/main.tsx', 'src/homepageArcadeIntegration.js']) {
  test(`${entry} mounts the meter, not just the bridge call`, async () => {
    const source = await read(entry);
    assert.match(source, /creditsExperience/, 'without this the bridge is undefined and the gate silently passes');
  });
}
