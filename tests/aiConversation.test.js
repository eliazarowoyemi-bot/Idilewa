import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { AI_CONVERSATION_LANGUAGES } from '../src/aiConversationLanguages.js';

const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const aiClientSource = await readFile(new URL('../src/aiChatClient.js', import.meta.url), 'utf8');
const stylesSource = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
const viteConfig = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8');

const AI_CHAT_ACTIONS = [
  'aichat-back',
  'aichat-settings',
  'aichat-change-guide',
  'aichat-select-guide',
  'aichat-translate',
  'aichat-toggle-translation',
  'aichat-toggle-autospeak',
  'aichat-listen',
  'aichat-replay',
  'aichat-pause',
  'aichat-slow',
  'aichat-mic',
  'aichat-focus-input',
];

test('the AI conversation page is a first-class route with its own shell', async () => {
  const routes = appSource.match(/const ROUTES = \[([\s\S]*?)\n  \];/)?.[1];
  assert.ok(routes, 'application routes should exist');
  assert.match(routes, /'ai-conversation'/);

  const shell = await readFile(new URL('../ai-conversation.html', import.meta.url), 'utf8');
  assert.match(shell, /data-default-route="ai-conversation"/);
  assert.match(shell, /<script type="module" src="\.\/app\.js"><\/script>/);
  assert.match(viteConfig, /'ai-conversation',/);

  assert.match(appSource, /page === 'ai-conversation' \|\| page\.startsWith\('tutor'\) \|\| page\.startsWith\('parent'\) \|\| page === 'families'/, 'the shared site header should be hidden on AI chat and family auth');
  assert.match(appSource, /page === 'ai-conversation' \|\| page\.startsWith\('tutor'\)/, 'AI chat renders its own full-bleed layout');
  assert.match(appSource, /if \(page === 'ai-conversation'\) initializeAiConversation\(\)/);
  assert.match(stylesSource, /body\[data-page="ai-conversation"\]/);
});

test('AI conversation keeps its full-height workspace while allowing the footer to scroll into view', () => {
  const pageStyles = stylesSource.match(/body\[data-page="ai-conversation"\] \{[\s\S]*?\n\}/)?.[0] || '';
  const mainStyles = stylesSource.match(/body\[data-page="ai-conversation"\] \.main-content \{[\s\S]*?\n\}/)?.[0] || '';

  assert.match(pageStyles, /min-height: 100svh;/);
  assert.doesNotMatch(pageStyles, /overflow:\s*hidden/);
  assert.match(mainStyles, /flex-direction: column;/);
  assert.match(stylesSource, /\.aichat-page\s*\{[\s\S]*?flex: 0 0 auto;/);
});

test('the AI conversation screen renders the guide card, thread, composer, and tabs', async () => {
  for (const className of ['aichat-header', 'aichat-focus', 'aichat-guide', 'aichat-thread', 'aichat-composer', 'aichat-tabs']) {
    assert.match(appSource, new RegExp(`class="${className}`), `${className} markup should exist`);
    assert.match(stylesSource, new RegExp(`\\.${className}\\b`), `${className} styles should exist`);
  }
  assert.match(appSource, /class="aichat-title" lang="\$\{esc\(language\.speechRecognitionLocale\)\}">\$\{esc\(language\.title\)\}/);
  assert.match(appSource, /class="aichat-tabs aichat-tabs-desktop"/);
  assert.match(appSource, /class="aichat-tabs aichat-tabs-mobile"/);
  const tabs = appSource.match(/const AICHAT_TABS = \[([\s\S]*?)\n  \];/)?.[1] || '';
  assert.match(tabs, /label: 'Home'/);
  assert.match(tabs, /label: 'Learn'/);
  assert.match(tabs, /label: 'Practice'/);
  assert.match(tabs, /label: 'Library'/);
  assert.doesNotMatch(tabs, /AI Chat|trainer/);
  assert.match(stylesSource, /\.aichat-tabs\s*\{[\s\S]*?grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
  assert.match(appSource, /id="aichat-audio-status" role="status"/);
  assert.doesNotMatch(appSource, /Live replies use Google Gemini|Live replies use Gemini|voice input and translation use Plotweaver|Avoid sharing personal details/);
  assert.match(stylesSource, /\.aichat-status-sr-only\s*\{[\s\S]*?clip-path: inset\(50%\);/);
  assert.match(appSource, /data-form="aichat-composer"/);
  assert.match(appSource, /class="aichat-focus-select"/);
  assert.match(appSource, /id="aichat-age-group"/);
  assert.match(appSource, /id="aichat-level"/);
  assert.match(appSource, /ageGroup: aiConversation\.ageGroup/);
  assert.match(appSource, /level: aiConversation\.level/);
  assert.match(appSource, /class="aichat-input"/);
  assert.match(appSource, /label: 'Practice', ico: 'message', active: true/);
  assert.match(appSource, /<a class="aichat-tab" href="#\/\$\{tab\.route\}" data-route="\$\{tab\.route\}">/);
});

test('each supported language has a dedicated guide and mapped portrait asset', async () => {
  assert.deepEqual(AI_CONVERSATION_LANGUAGES.map(({ id }) => id), ['yo', 'ig', 'ha', 'sw', 'pcm']);
  const portraitPaths = AI_CONVERSATION_LANGUAGES.slice(0, 4).map(({ teacher }) => teacher.image);
  assert.equal(new Set(portraitPaths).size, portraitPaths.length);
  assert.equal(AI_CONVERSATION_LANGUAGES[0].teacher.name, 'Iya Aduke');
  assert.equal(AI_CONVERSATION_LANGUAGES[1].teacher.name, 'Ngozi Nwosu');
  assert.equal(AI_CONVERSATION_LANGUAGES[2].teacher.name, 'Aisha Muhammad');
  assert.equal(AI_CONVERSATION_LANGUAGES[3].teacher.name, 'Amina Juma');
  assert.deepEqual(
    portraitPaths,
    [
      '/assets/aistudio/v5-role-tutor-800_e8b802fd.webp',
      '/assets/aistudio/v5-m-tutor-800_063f6277.webp',
      '/assets/aistudio/v5-m-verification-800_505686bb.webp',
      '/assets/aistudio/v5-dest-tutor-800_c3a91f64.webp',
    ],
  );
  assert.equal(AI_CONVERSATION_LANGUAGES[4].teacher.name, 'Aunty Kemi');
  assert.equal(AI_CONVERSATION_LANGUAGES[4].teacher.image, '');
  await Promise.all(portraitPaths.map((image) => (
    access(new URL(`../public${image}`, import.meta.url))
  )));
});

test('every AI chat control is wired through the shared action handler', () => {
  assert.match(appSource, /if \(action\.startsWith\('aichat-'\)\) \{ handleAiConversationAction\(action, el\); return; \}/);
  assert.match(appSource, /function handleAiConversationAction\(action, el\)/);
  for (const action of AI_CHAT_ACTIONS) {
    assert.match(appSource, new RegExp(`data-action="${action}"`), `${action} should be rendered in the markup`);
    assert.match(appSource, new RegExp(`case '${action}':`), `${action} should have a handler branch`);
  }
  assert.match(appSource, /if \(type === 'aichat-composer'\)/);
  assert.match(appSource, /retry\.dataset\.action = 'aichat-retry'/);
  assert.match(appSource, /if \(el\.matches\('\.aichat-focus-select'\)\)/);
  assert.match(appSource, /closest\('\.aichat-popover, \[data-action="aichat-settings"\], \[data-action="aichat-change-guide"\]'\)/);
});

test('AI Conversation uses language configuration for translation and speech settings', () => {
  assert.match(appSource, /import \{ loadAiChatConversation, sendAiChatMessage \} from '\.\/src\/aiChatClient\.js'/);
  assert.match(appSource, /sendAiChatMessage\(\{[\s\S]*?language: aiChatLanguage\(\)\.id/);
  assert.match(appSource, /conversationId: aiConversation\.conversationId/);
  assert.match(appSource, /synthesizeSpeech\(\{/);
  assert.match(appSource, /transcribeSpeech\(recording, language\.speechRecognitionLanguage\)/);
  assert.match(appSource, /translateWithService\(\{/);
  assert.match(appSource, /placeholder="\$\{esc\(language\.inputPlaceholder\)\}/);
  assert.match(appSource, /data-speech-recognition-locale="\$\{esc\(language\.speechRecognitionLocale\)\}"/);
  assert.match(appSource, /data-text-to-speech-locale="\$\{esc\(language\.textToSpeechLocale\)\}"/);
  assert.match(aiClientSource, /\/api\/ai\/conversation/);
  assert.doesNotMatch(appSource, /translateWithGoogle|Google Cloud Translation|GOOGLE_TRANSLATE_API_KEY/);
  assert.match(appSource, /retry\.dataset\.action = 'aichat-retry'/);
  assert.match(appSource, /function changeAiChatLanguage\(languageId\)/);
  assert.match(appSource, /aiConversation\.languageId = nextLanguage\.id/);
  assert.match(appSource, /aiConversation\.messages = \[\]/);
  assert.doesNotMatch(appSource, /AICHAT_SEED_MESSAGES|Google Gemini|GEMINI_API_KEY/);
});

test('AI chat animation respects reduced motion preferences', () => {
  const reducedMotion = stylesSource.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g) || [];
  assert.ok(reducedMotion.some((block) => /aichat/.test(block)), 'AI chat animations should be disabled for reduced motion');
});

test('the AI conversation page reflows into a rail and thread workspace on wide screens', () => {
  const tablet = stylesSource.match(/@media \(min-width: 620px\) \{[\s\S]*?\n\}/)?.[0] || '';
  const desktop = stylesSource.match(/@media \(min-width: 1024px\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(tablet, 'a tablet breakpoint should keep the single-column shell');
  assert.match(tablet, /\.aichat-page \{[\s\S]*?max-width: 960px;/);
  assert.match(stylesSource, /\.aichat-iconbtn \{[\s\S]*?width: 44px;[\s\S]*?height: 44px;/);
  assert.match(stylesSource, /\.aichat-focus \{[\s\S]*?height: 44px;/);
  assert.match(stylesSource, /\.aichat-tab \{[\s\S]*?min-height: 44px;/);
  assert.ok(desktop, 'a desktop breakpoint should own the workspace layout');
  assert.match(desktop, /grid-template-areas:\s*\n\s*"head head"\s*\n\s*"rail chat"\s*\n\s*"rail comp";/);
  assert.match(desktop, /grid-template-columns: minmax\(320px, 30%\) minmax\(0, 1fr\);/);
  assert.match(desktop, /\.aichat-guide-media \{ height: min\(48vh, 30vw, 440px\);/);
  assert.match(desktop, /\.aichat-scroll \{ display: contents; \}/);
  assert.match(desktop, /\.aichat-thread \{[\s\S]*?overflow-y: auto;/);
  assert.match(desktop, /\.aichat-tab \{[\s\S]*?flex-direction: row;/);
  assert.match(desktop, /\.aichat-tabs-desktop \{[\s\S]*?display: grid;/);
  assert.match(desktop, /grid-template-columns: repeat\(4, max-content\)/);
  assert.match(desktop, /\.aichat-tabs-mobile \{ display: none; \}/);
  assert.match(desktop, /padding: clamp\(16px, 2\.2vw, 32px\)/);
  assert.match(desktop, /border-radius: 32px;/);
  assert.match(desktop, /background: var\(--aichat-green-deep\);[\s\S]*?color: #FFFFFF;/i);
  assert.match(appSource, /function aiChatScrollContainers\(\)/);
  assert.match(appSource, /const overflowY = window\.getComputedStyle\(el\)\.overflowY;/);
  assert.match(appSource, /thread\.classList\.toggle\('is-scrolled', thread\.scrollTop > 4\)/);
  assert.match(stylesSource, /\.aichat-scroll\.has-more-below \{/);
  assert.match(stylesSource, /\.aichat-thread\.is-scrolled \{/);
  assert.match(desktop, /width: 100%;/);
  assert.match(desktop, /max-width: 1680px;/);
  assert.match(desktop, /height: min\(1000px, calc\(100svh - 64px\)\);/);
  assert.match(desktop, /\.aichat-thread \{[\s\S]*?padding: clamp\(18px, 1\.8vw, 30px\) clamp\(20px, 2vw, 34px\);/);
  assert.match(desktop, /\.aichat-bubble-guide \{ max-width: min\(84%, 820px\);/);
  assert.match(desktop, /\.aichat-bubble-user \{ max-width: min\(74%, 640px\);/);
  assert.match(stylesSource, /\.aichat-thread \{ padding: 18px; \}/);
  assert.match(stylesSource, /\.aichat-composer \{ grid-template-columns: 48px minmax\(0, 1fr\) 48px; gap: 8px; padding-inline: 12px; \}/);
});

test('the credit meter rides in the page header, not over the composer', () => {
  assert.match(appSource, /<span class="aichat-credits" data-credits-meter-host><\/span>/);
  assert.match(appSource, /import \{ syncCreditsMeterPlacement \} from '\.\/src\/creditsExperience\.js';/);
  assert.match(appSource, /function initializeAiConversation\(\) \{\s*aiChatPageActive = true;\s*syncCreditsMeterPlacement\(\);/);
  assert.match(stylesSource, /\.aichat-credits:empty \{ display: none; \}/);
});

test('the floating help bubble stays off the conversation screen', () => {
  assert.match(stylesSource, /body\[data-page="ai-conversation"\] #idilewa-support-assistant \.id-support-launcher/);
  assert.match(appSource, /case 'aichat-help':/);
  assert.match(appSource, /#idilewa-support-assistant \.id-support-launcher/);
});
