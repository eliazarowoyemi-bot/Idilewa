import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the old homepage display is gone from the index page', () => {
  assert.match(appSource, /<title>Ìdíléwa Language Academy<\/title>/);
  assert.doesNotMatch(appSource, /Welcome Back/);
  assert.doesNotMatch(appSource, /Pick A Language And Keep Going/);
  assert.doesNotMatch(appSource, /Stories, Songs And Games That Teach Children The Languages Of Home/);
  assert.doesNotMatch(appSource, /id="home"/);
  assert.doesNotMatch(appSource, /class="home-v2"/);
  assert.doesNotMatch(appSource, /class="heroIllustration"/);
  assert.doesNotMatch(appSource, /homeLanguages/);
  assert.match(appSource, /id="learning"/);
  assert.match(appSource, /id="heritageLab"/);
});

test('the old homepage no longer has its own render script', () => {
  assert.doesNotMatch(appSource, /function renderHome\(\)/);
  assert.doesNotMatch(appSource, /function homeAgeSelect\(/);
  assert.doesNotMatch(appSource, /const discoverMap=/);
});

test('the single app includes the learning, coding, conversation, and heritage destinations', () => {
  for (const id of ['learning', 'codeLab', 'heritageLab']) {
    assert.match(appSource, new RegExp(`id="${id}"`), `${id} view should be included`);
  }
  assert.doesNotMatch(appSource, /id="home"/, 'the old home view should be removed');
  assert.match(appSource, /if\(id==='home'\)id='learning'/);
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

  assert.doesNotMatch(appSource, /class="featureTile ai"/);
  assert.doesNotMatch(appSource, /go\('aiChat'\)/);

  assert.match(shell, /<strong>AI conversation<\/strong>/);
  assert.match(shell, /<a class="p1-more-card" href="\/ai-conversation">/);
  assert.match(shell, /href="\/ai-conversation">Start an AI conversation<\/a>/);
  assert.doesNotMatch(shell, /data-app-goto="aiChat"/, 'the shell no longer opens a tutor view');

  assert.match(conversation, /data-default-route="ai-conversation"/);
  assert.match(conversation, /<title>AI Conversation/);
});
