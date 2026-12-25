import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const familyTasksSource = await readFile(new URL('../src/familyTasks.js', import.meta.url), 'utf8');

test('signing out hands the page over to the account card', () => {
  assert.match(appSource, /function openAccountDialog\(\{ role = 'parent', mode = 'signin', required = false \} = \{\}\)/);
  assert.match(appSource, /import\('\.\/src\/authDialog\.js'\)\s*\n\s*\.then\(\(\{ openAuthDialog \}\) => openAuthDialog\(\{ role, mode, required \}\)\)/);
  // Both the success and the failure path of sign-out open the card.
  assert.equal(
    appSource.match(/openAccountDialog\(\{ role: accountDialogRoleFor\(parseLocation\(\)\.page\), mode: 'signin' \}\);/g)?.length,
    2,
  );
});

test('a protected page with no session opens the card once per visit', () => {
  assert.match(appSource, /const dialogKey = `\$\{page\}:\$\{dialogUser\?\.id \|\| 'guest'\}`;/);
  assert.match(appSource, /if \(needsAccountDialog\(page, dialogUser\)\) \{\s*\n\s*openAccountDialog\(\{ role: accountDialogRoleFor\(page\)/);
  assert.match(appSource, /function needsAccountDialog\(page, user\) \{\s*\n\s*if \(user\) return false;/);
  for (const route of ['tutor-login', 'tutor-signup', 'parent-login', 'parent-signup']) {
    assert.ok(appSource.includes(`page === '${route}'`), `${route} opens the card`);
  }
  assert.match(appSource, /page\.startsWith\('parent-'\) && page !== 'parent-welcome'/);
});

test('the tutor gates open the card instead of linking to a dead end', () => {
  assert.doesNotMatch(appSource, /href="#\/tutor-login\?next=\$\{page\}"/);
  assert.equal(
    appSource.match(/data-action="account-auth-open" data-role="tutor"/g)?.length,
    3,
  );
  assert.match(appSource, /case 'account-auth-open': \{[\s\S]*?openAccountDialog\(\{ role: dialogRole, mode:/);
});

test('signing out of family tasks returns to the card', () => {
  assert.equal(familyTasksSource.match(/window\.location\.assign\('\/\?role=parent&mode=signin'\);/g)?.length, 2);
  assert.doesNotMatch(familyTasksSource, /window\.location\.assign\('\/'\);/);
});
