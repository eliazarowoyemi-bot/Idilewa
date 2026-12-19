import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const composerSource = await readFile(new URL('../src/supportComposer.js', import.meta.url), 'utf8');
const assistantSource = await readFile(new URL('../src/supportAssistant.js', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

const supportPages = ['about.html', 'faq.html', 'pricing.html'];

test('support messages are sent from the page through the server, not through a mail client', () => {
  assert.match(composerSource, /const ENDPOINT = '\/api\/guardian\/contact';/);
  assert.match(composerSource, /fetch\(ENDPOINT,/);
  assert.doesNotMatch(composerSource, /location\.href\s*=\s*['"`]mailto:/);
  assert.doesNotMatch(composerSource, /window\.open\(\s*['"`]mailto:/);
});

test('the composer checks the reply address and message length before sending', () => {
  assert.match(composerSource, /export function validateSupportMessage/);
  assert.match(composerSource, /const MIN_MESSAGE = 10;/);
  assert.match(composerSource, /if \(!EMAIL_PATTERN\.test\(String\(email \|\| ''\)\.trim\(\)\)\) return 'Enter a valid email address\.';/);
});

test('every support link rendered by the app opens the composer', () => {
  const anchors = appSource.match(/<a\b[^>]*href="mailto:[^"]*"[^>]*>/g) || [];
  assert.ok(anchors.length >= 4, 'the app keeps its contact addresses');
  for (const anchor of anchors) {
    assert.match(anchor, /data-support-message/, `app support link should open the composer: ${anchor}`);
  }
});

test('every support link on the static pages opens the composer', async () => {
  for (const page of supportPages) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), 'utf8');
    const anchors = html.match(/<a\b[^>]*href="mailto:[^"]*"[^>]*>/g) || [];
    assert.ok(anchors.length, `${page} should keep a contact address`);
    for (const anchor of anchors) {
      assert.match(anchor, /data-support-message/, `${page} support link should open the composer: ${anchor}`);
    }
  }
});

test('the help assistant and the site footer offer the in-app message path', () => {
  assert.match(assistantSource, /import '\.\/supportComposer\.js';/);
  assert.match(assistantSource, /href="mailto:support@idilewa\.com" data-support-message/);
});

test('the family dashboard offers messaging instead of a disabled notice', () => {
  assert.doesNotMatch(appSource, /Direct messages aren’t enabled yet\./);
  assert.match(appSource, /<h2>Message the Idilewa team directly\.<\/h2>/);
  assert.match(appSource, /data-action="contact-idilewa">Message the team /);
  assert.match(appSource, /import \{ openSupportComposer \} from '\.\/src\/supportComposer\.js';/);
  assert.match(appSource, /openSupportComposer\(\{ name: user\?\.name \|\| '', email: user\?\.email \|\| '', topic: 'support' \}\);/);
});

test('one composer implementation serves the dashboard and the public pages', () => {
  assert.doesNotMatch(appSource, /data-contact-form/);
  assert.doesNotMatch(appSource, /function handleContactFormSubmit/);
});
