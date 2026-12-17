import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));

// styles/site-footer.css ships a global `.btn` / `.primary` rule and loads after
// each page's inline styles, so a page that reuses those names gets repainted:
// the ghost variant ends up white on white.
const RESERVED_CLASSES = ['btn', 'primary', 'ghost', 'alt', 'button-primary', 'button-outline'];

async function classTokens(file) {
  const source = await readFile(join(root, file), 'utf8');
  return source.match(/class="[^"]*"/g) || [];
}

test('the footer stylesheet owns the global .btn rule', async () => {
  const footer = await readFile(join(root, 'styles/site-footer.css'), 'utf8');
  assert.match(footer, /\.btn\s*,/);
});

for (const page of ['tutors.html', 'tutor-verification.html']) {
  test(`${page} keeps its own button class names`, async () => {
    for (const attribute of await classTokens(page)) {
      const tokens = attribute.slice('class="'.length, -1).split(/\s+/).filter(Boolean);
      const clashes = tokens.filter((token) => RESERVED_CLASSES.includes(token));
      assert.deepEqual(clashes, [], `${page} reuses ${clashes.join(', ')}`);
    }
  });
}

test('the verification page reads the document list the config endpoint sends', async () => {
  const page = await readFile(join(root, 'src/tutorVerificationPage.js'), 'utf8');
  const server = await readFile(join(root, 'src/server/tutorVerification.js'), 'utf8');
  assert.match(server, /documents:\s*REQUIRED_DOCUMENTS/);
  assert.match(page, /state\.config\?\.documents/);
});
