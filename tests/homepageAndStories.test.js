import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('homepage follows the supplied language academy design', () => {
  assert.match(appSource, /<title>Ìdíléwa Language Academy<\/title>/);
  assert.match(appSource, /Our Language\./);
  assert.match(appSource, /Our Future\./);
  assert.doesNotMatch(appSource, /Learn\. Speak\. Connect\./);
  assert.match(appSource, /Choose Your Language/);
  assert.match(appSource, /Voice Lessons/);
  assert.match(appSource, /Heritage Stories/);
});

test('homepage hero keeps its illustration and excludes the dark canvas overlays', () => {
  assert.match(appSource, /class="heroIllustration"/);
  assert.doesNotMatch(appSource, /src="\.\/src\/hero(?:Mascot|Pixels)\.js"/);
});

test('the single app includes the learning, coding, conversation, and heritage destinations', () => {
  for (const id of ['home', 'learning', 'codeLab', 'heritageLab']) {
    assert.match(appSource, new RegExp(`id="${id}"`), `${id} view should be included`);
  }
  assert.match(appSource, /function go\(id\)/);
  assert.match(appSource, /function renderLesson\(/);
  assert.match(appSource, /function sendIdilewaChat\(/);
});

test('the supplied page includes its games, collapsible guides, and embedded game experiences', () => {
  for (const game of [
    'First Programme',
    'Orbit Breaker',
    'Hide &amp; Seek',
    'Fruit Maths',
    'Science Lab',
    'Little Chefs',
  ]) {
    assert.ok(appSource.includes(game), `${game} should be included`);
  }
  assert.match(appSource, /<details[^>]*class="game-instructions"/);
  assert.match(appSource, /id="orbitFrame"/);
  assert.match(appSource, /id="hideFrame"/);
});

test('the supplied interface includes responsive and reduced-motion styles', () => {
  assert.match(appSource, /@media\(max-width:/);
  assert.match(appSource, /prefers-reduced-motion:reduce/);
});

test('AI conversation is the destination, not the old tutor screen', async () => {
  const shell = await readFile(new URL('../src/homeAppShell.js', import.meta.url), 'utf8');
  const conversation = await readFile(new URL('../ai-conversation.html', import.meta.url), 'utf8');

  assert.doesNotMatch(appSource, /id="aiChat"/, 'the tutor section is gone from the home page');
  assert.doesNotMatch(appSource, /go\('aiChat'\)/, 'nothing sends the home page to the removed tutor section');
  assert.doesNotMatch(appSource, /Ìjìròrò Tutor/, 'the old tutor name is gone');
  assert.doesNotMatch(appSource, /Offline tones/, 'the old tutor promise is gone');

  assert.match(appSource, /class="featureTile ai"[^>]*location\.href='\/ai-conversation'/);
  assert.match(appSource, />AI conversation<\/button>/);

  assert.match(shell, /<strong>AI conversation<\/strong>/);
  assert.match(shell, /<a class="p1-more-card" href="\/ai-conversation">/);
  assert.match(shell, /href="\/ai-conversation">Start an AI conversation<\/a>/);
  assert.doesNotMatch(shell, /data-app-goto="aiChat"/, 'the shell no longer opens a tutor view');

  assert.match(conversation, /data-default-route="ai-conversation"/);
  assert.match(conversation, /<title>AI Conversation/);
});
