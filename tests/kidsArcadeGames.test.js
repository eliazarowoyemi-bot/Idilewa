import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { HOMEPAGE_ARCADE_GAMES } from '../src/homepageArcadeIntegration.js';
import { createStandaloneAppPlugin } from '../src/standaloneAppRoutes.js';
import { verifyGameCompletionMessage } from '../src/gameCompletion.js';
import test from 'node:test';

const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const kidsHtml = await readFile(new URL('../kids.html', import.meta.url), 'utf8');
const completionSource = await readFile(new URL('../src/gameCompletion.js', import.meta.url), 'utf8');
const integrationSource = await readFile(new URL('../src/homepageArcadeIntegration.js', import.meta.url), 'utf8');
const racerHtml = await readFile(new URL('../public/games/turbo-racers.html', import.meta.url), 'utf8');
const ludoHtml = await readFile(new URL('../public/games/balloon-ludo.html', import.meta.url), 'utf8');
const phase3Source = await readFile(new URL('../src/phase3Experience.js', import.meta.url), 'utf8');
const phase3Styles = await readFile(new URL('../styles/phase3-playground-stories.css', import.meta.url), 'utf8');
const rootDirectory = resolve(fileURLToPath(new URL('..', import.meta.url)));
const plugin = createStandaloneAppPlugin(rootDirectory);

function assertInlineScriptsParse(html, filename) {
  let scriptIndex = 0;
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (match[1].trim()) {
      assert.doesNotThrow(
        () => new vm.Script(match[1], { filename: `${filename}#script-${scriptIndex}` }),
        `${filename} script ${scriptIndex} should parse`,
      );
      scriptIndex += 1;
    }
  }
  assert.ok(scriptIndex > 0, `${filename} should include playable game logic`);
}

test('arcade games join the Code Playground cards and shared game selector', () => {
  assert.deepEqual(
    HOMEPAGE_ARCADE_GAMES.map(({ id, path }) => [id, path]),
    [
      ['turbo-racers', '/games/turbo-racers?embed=1'],
      ['balloon-ludo', '/games/balloon-ludo?embed=1'],
    ],
  );
  assert.match(indexHtml, /id="all-coding-games"/);
  assert.match(indexHtml, /id="arcade-merged-frame"/);
  assert.match(integrationSource, /className = 'game-directory-card'/);
  assert.match(integrationSource, /gameFrame\.src = game\.path/);
  assert.match(integrationSource, /switcherHeading\.textContent = `🎮 Select a game · /);

  const transformedHome = plugin.transformIndexHtml.handler(indexHtml, {
    filename: resolve(rootDirectory, 'index.html'),
  });
  assert.match(transformedHome, /src="\/src\/homepageArcadeIntegration\.js"/);
  assert.match(transformedHome, /history\.replaceState\(null, '', location\.pathname \+ location\.hash\)/);
});

test('the legacy Kids Arcade route opens the shared Code Playground catalogue', () => {
  const transformed = plugin.transformIndexHtml.handler(kidsHtml, {
    filename: resolve(rootDirectory, 'kids.html'),
  });

  assert.match(transformed, /location\.replace\("\/\?view=codeLab#all-coding-games"\)/);
  assert.match(transformed, /href="\/\?view=codeLab#all-coding-games"/);
});

test('the academy merges the game-vocabulary accordion into the coding challenges', () => {
  assert.match(indexHtml, /Game Words &amp; Translations · Àwọn Ọ̀rọ̀ Eré/);
  assert.match(indexHtml, /<details class="id-approved-accordion">/);
});

test('the game arena has one set of tools and plays words through the studio voice', () => {
  assert.doesNotMatch(phase3Source, /p3-arena-dock|p3ArenaDock/);
  assert.doesNotMatch(phase3Styles, /p3-arena-dock/);
  assert.match(phase3Source, /import \{ synthesizeSpeech \} from '\.\/voiceClient\.js'/);
  assert.match(phase3Source, /synthesizeSpeech\(\{ text: phrase, language: LANGUAGE_CODES\[lang\] \|\| 'yo'/);
  assert.match(phase3Source, /'Yorùbá': 'yo'/);
  assert.match(phase3Source, /data-p3-open-sheet="vocab"/);
});

test('game word cards play through the Plotweaver studio voice, not the device voice', () => {
  assert.ok((indexHtml.match(/\/api\/plotweaver\/speech/g) || []).length >= 5);
  assert.doesNotMatch(indexHtml, /new SpeechSynthesisUtterance\((?:tr|translated)\)/);
  assert.doesNotMatch(indexHtml, /Device voice availability varies/);
  assert.match(indexHtml, /Tap a word to hear it in the studio voice\./);
});

test('both supplied game pages parse and report only completed-run progress', () => {
  assert.match(racerHtml, /<title>Ìdíléwa Turbo Racers<\/title>/);
  assert.match(racerHtml, /game:'turbo-racers',outcome:win\?'won':'finished'/);
  assert.match(ludoHtml, /<title>Ìdíléwa Balloon Ludo 2\.0/);
  assert.match(ludoHtml, /game:'balloon-ludo',outcome:'won'/);
  assertInlineScriptsParse(racerHtml, 'turbo-racers.html');
  assertInlineScriptsParse(ludoHtml, 'balloon-ludo.html');
  assert.doesNotMatch(racerHtml + ludoHtml, /https?:\/\/|fetch\(|XMLHttpRequest|WebSocket\(/i);
});

test('game results must match the same-origin game frame and validated completion values', () => {
  const frame = {
    contentWindow: {},
    getAttribute: () => '/games/turbo-racers?embed=1',
  };
  const payload = {
    type: 'idilewa-game-complete',
    game: 'turbo-racers',
    outcome: 'won',
    score: 18,
    difficulty: 'easy',
    language: 'yo',
  };
  const event = { origin: 'https://idilewa.com', source: frame.contentWindow, data: payload };

  assert.deepEqual(verifyGameCompletionMessage(event, frame, event.origin), {
    game: 'turbo-racers',
    outcome: 'won',
    score: 18,
    difficulty: 'easy',
    language: 'yo',
  });
  assert.equal(verifyGameCompletionMessage({ ...event, origin: 'https://attacker.example' }, frame, event.origin), null);
  assert.equal(verifyGameCompletionMessage({ ...event, source: {} }, frame, event.origin), null);
  assert.equal(verifyGameCompletionMessage({ ...event, data: { ...payload, score: -1 } }, frame, event.origin), null);
  assert.equal(verifyGameCompletionMessage({ ...event, data: { ...payload, language: 'xx' } }, frame, event.origin), null);
  assert.equal(verifyGameCompletionMessage({ ...event, data: { ...payload, outcome: 'unknown' } }, frame, event.origin), null);
  assert.match(completionSource, /event\.origin !== origin/);
});
