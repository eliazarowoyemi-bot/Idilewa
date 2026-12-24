import assert from 'node:assert/strict';
import test from 'node:test';
import { audienceRecipients, emailMatchPatterns, maskEmail, splitEmails } from '../src/server/lessonAudience.js';

test('masked addresses keep the domain but hide the mailbox', () => {
  assert.equal(maskEmail('ada.okafor@gmail.com'), 'a•••@gmail.com');
  assert.equal(maskEmail('  Tunde.Bello@Gmail.com '), 't•••@gmail.com');
  assert.equal(maskEmail('x@y.com'), 'x•@y.com');
  assert.equal(maskEmail(''), '');
  assert.equal(maskEmail('not-an-address'), '');
  assert.equal(maskEmail(null), '');
});

test('stored address lists survive a round trip', () => {
  assert.deepEqual(
    splitEmails('ada@example.com, tunde@example.com'),
    ['ada@example.com', 'tunde@example.com'],
  );
  assert.deepEqual(splitEmails('a@b.com; a@b.com\n c@d.org'), ['a@b.com', 'c@d.org']);
  assert.deepEqual(splitEmails(''), []);
  assert.deepEqual(splitEmails(null), []);
  assert.deepEqual(splitEmails('broken, nope'), []);
});

test('every child and guardian gets one address, with duplicates dropped', () => {
  const recipients = audienceRecipients([
    { childId: 'a', name: 'Ada', email: 'ada@example.com', guardianEmail: 'mum@example.com' },
    { childId: 'b', name: 'Tunde', email: 'tunde@example.com', guardianEmail: 'mum@example.com' },
    { childId: 'c', name: 'Bisi', email: '', guardianEmail: '' },
  ]);
  assert.deepEqual(recipients, [
    { email: 'ada@example.com', name: 'Ada', role: 'child' },
    { email: 'mum@example.com', name: 'Ada', role: 'guardian' },
    { email: 'tunde@example.com', name: 'Tunde', role: 'child' },
  ]);
});

test('shared lessons are matched on whole addresses, never on a substring', () => {
  const patterns = emailMatchPatterns(['Ada@Example.com', 'tunde@example.com', 'broken']);
  assert.deepEqual(patterns, [
    'child_email.eq.ada@example.com',
    'child_email.ilike."ada@example.com, %"',
    'child_email.ilike."%, ada@example.com"',
    'child_email.ilike."%, ada@example.com, %"',
    'child_email.eq.tunde@example.com',
    'child_email.ilike."tunde@example.com, %"',
    'child_email.ilike."%, tunde@example.com"',
    'child_email.ilike."%, tunde@example.com, %"',
  ]);
  assert.equal(patterns.some((pattern) => /%\.com%/.test(pattern)), false);
  assert.deepEqual(emailMatchPatterns([]), []);
  assert.equal(emailMatchPatterns(['a@b.com', 'c@d.com'], { limit: 1 }).length, 4);
  assert.deepEqual(
    emailMatchPatterns(['a@b.com'], { column: 'parent_email' })[0],
    'parent_email.eq.a@b.com',
  );
});
