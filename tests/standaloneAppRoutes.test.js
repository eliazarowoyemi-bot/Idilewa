import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createStandaloneAppPlugin } from '../src/standaloneAppRoutes.js';

const rootDirectory = resolve(fileURLToPath(new URL('..', import.meta.url)));
const plugin = createStandaloneAppPlugin(rootDirectory);
const appSource = await readFile(resolve(rootDirectory, 'index.html'), 'utf8');

function transformEntry(filename, html = '') {
  return plugin.transformIndexHtml.handler(html, { filename: resolve(rootDirectory, filename) });
}

function assertSupportAssistant(html) {
  const assistantScripts = html.match(
    /<script\b(?=[^>]*src="\/src\/supportAssistant\.js")[^>]*>/g,
  ) || [];

  assert.equal(assistantScripts.length, 1);
  assert.match(assistantScripts[0], /type="module"/);
  assert.doesNotMatch(html, /agentency\.com|data-widget-token/);
}

test('homepage serves the supplied academy app and guards its optional embedded controls', () => {
  const transformed = transformEntry('index.html', appSource);

  assert.match(transformed, /Our Language\./);
  assert.match(transformed, /function go\(id\)/);
  assert.match(transformed, /Fruit Maths/);
  assert.match(transformed, /Little Scientists/);
  assert.doesNotMatch(transformed, /document\.getElementById\("footerYear"\)\.textContent=/);
  assert.doesNotMatch(transformed, /const root=document\.querySelector\('\.bilingualGame'\), sel=root\.querySelector\(/);
  assert.doesNotMatch(transformed, /const root=document\.querySelector\(&#x27;\.bilingualGame&#x27;\), sel=root\.querySelector\(/);
  assert.match(transformed, /id="idilewa-accessibility-overrides"/);
  assert.match(transformed, /\.premium-auth-link/);
  assert.match(transformed, /<h2>Source<\/h2>/);
  assert.match(transformed, /urlSearchParams|URLSearchParams/);
  assert.match(transformed, /\/ai-conversation\.html/);
  assert.match(transformed, /href="\/creative-studio\.html">🎨 Creative Studio<\/a>/);
  assert.match(transformed, /Tutorship/);
  assert.match(transformed, /link\.href = '\/tutor\.html'/);
  assert.match(transformed, /Sign in/);
  assert.match(transformed, /src="\/src\/homepageArcadeIntegration\.js"/);
  assert.match(transformed, /\/about\.html/);
  assert.match(transformed, /link\.href = '\/parents\.html#\/parent-login'/);
  assert.match(transformed, /link\.href = '\/parents\.html#\/parent-signup'/);
  assert.match(transformed, /<sakuga-button type="button" class="sakuga-hero-primary" onclick="go\('academy'\)">/);
  assert.match(transformed, /<sakuga-button type="button" variant="secondary" class="sakuga-hero-secondary" onclick="go\('codeLab'\)">/);
  assert.match(transformed, /src="\/src\/siteFooter\.js"/);
  assert.match(appSource, /src="\.\/src\/languageLab\.js"/);
  assert.match(transformed, /if \(!window\.IdilewaLanguageLab\) initializeLegacyLearningExperience\(window\.IdilewaLegacyBindings\)/);
  assert.match(transformed, /src\/legacyLearningEngine\.js/);
  assert.match(transformed, /if \(id === 'heritageLab'\) \{\s*location\.assign\('\/heritage-library'\)/);
  assertSupportAssistant(transformed);
});

test('Sounds & Vowels is not shipped or linked', async () => {
  const transformed = transformEntry('index.html', appSource);
  const navigationSource = await readFile(resolve(rootDirectory, 'src/siteNav.js'), 'utf8');
  const routeSource = await readFile(resolve(rootDirectory, 'src/standaloneAppRoutes.js'), 'utf8');
  const languageLabSource = await readFile(resolve(rootDirectory, 'src/languageLab.js'), 'utf8');
  const legacyEngineSource = await readFile(resolve(rootDirectory, 'src/legacyLearningEngine.js'), 'utf8');

  assert.doesNotMatch(transformed, /phoneticsLab|Sounds &amp; Vowels|Vowel, Consonant &amp; Tone Lab/);
  assert.doesNotMatch(navigationSource, /phoneticsLab|Sounds & Vowels/);
  assert.doesNotMatch(routeSource, /phoneticsLab|Sounds &amp; Vowels/);
  assert.doesNotMatch(languageLabSource, /phoneticsLab|renderPhonetics|IdilewaPhonetics/);
  assert.doesNotMatch(legacyEngineSource, /phoneticsLab|Sounds & Vowels|mountPhonetics/);
});

test('homepage header keeps Home, Voice Lessons, and Code visible with grouped links', () => {
  const transformed = transformEntry('index.html', appSource);
  const header = transformed.match(/<header\b[\s\S]*?<\/header>/)?.[0] || '';

  assert.match(transformed, /<nav aria-label="Main navigation" class="id-nav__links">/);
  assert.match(transformed, /data-id-primary="home" href="\/">Home/);
  assert.match(transformed, /data-id-primary="voiceLessons" href="\/voice_lessons\.html">Voice Lessons/);
  assert.match(transformed, /data-id-primary="code" href="\/development-center\.html">Code/);
  assert.match(transformed, /<a class="id-btn id-btn--primary id-nav__cta" href="\/parents\.html#\/parent-signup">Get Started/);
  assert.doesNotMatch(header, /<sakuga-button[^>]*class="sakuga-nav-cta"/);
  assert.match(transformed, /id="idHomeMenu"[\s\S]*?href="\/about\.html">About Ìdíléwa/);
  assert.match(transformed, /id="idHomeMenu"[\s\S]*?href="\/faq\.html">FAQ/);
  assert.match(transformed, /id="idHomeMenu"[\s\S]*?href="\/pricing\.html">Pricing/);
  assert.match(transformed, /id="idVoiceLessonsMenu"[\s\S]*?href="\/\?view=academy">Language Academy/);
  assert.match(transformed, /id="idVoiceLessonsMenu"[\s\S]*?href="\/tutor\.html">Live Tutors/);
  assert.match(transformed, /id="idCodeMenu"[\s\S]*?href="\/\?view=codeLab#all-coding-games">All games/);
  assert.match(transformed, /id="idCodeMenu"[\s\S]*?href="\/creative-studio\.html">Creative Studio/);
});

test('homepage drawer keeps unique destinations without repeating the primary navigation', async () => {
  const navigationSource = await readFile(resolve(rootDirectory, 'src/siteNav.js'), 'utf8');
  const appSource = await readFile(resolve(rootDirectory, 'app.js'), 'utf8');
  const homepageMarkup = await readFile(resolve(rootDirectory, 'index.html'), 'utf8');
  const destinations = navigationSource.match(/const NAVIGATION_DESTINATIONS = \[([\s\S]*?)\n\];/)?.[1] || '';
  const appMenu = appSource.match(/const MENU_NAV = \[([\s\S]*?)\n  \];/)?.[1] || '';

  assert.match(navigationSource, /label\.textContent = 'Menu'/);
  assert.match(homepageMarkup, /class="id-menu-btn"[^>]*popovertarget="idDrawer"/);
  assert.match(homepageMarkup, /<nav aria-labelledby="idDrawerTitle" class="id-drawer id-popover"[^>]*id="idDrawer" popover/);
  assert.doesNotMatch(homepageMarkup, /<dialog[^>]*id="idDrawer"/);
  assert.match(homepageMarkup, /class="id-drawer__foot"><a[^>]*>Sign in<\/a><sakuga-button[^>]*>Get Started<\/sakuga-button><\/div>/);
  assert.match(transformEntry('index.html', homepageMarkup), /class="id-drawer__foot"><a[^>]*>Sign in<\/a><a class="id-btn id-btn--primary id-nav__cta" href="\/parents\.html#\/parent-signup">Get Started<\/a><\/div>/);
  for (const destination of [
    "['/profile.html', 'My Progress']",
    "['/heritage-library', 'Heritage Library']",
    "['/ai-conversation.html', 'AI Conversation']",
    "['/milestone-achievement.html', 'Moral Champions']",
    "['/tutor.html', 'Tutorship']",
    "['/parents.html', 'For Families']",
    "['/family-tasks.html', 'Family Tasks']",
  ]) {
    assert.ok(navigationSource.includes(destination), `drawer should include ${destination}`);
  }
  assert.match(destinations, /Your learning/);
  assert.doesNotMatch(destinations, /'Home'|'Language Academy'|'Development Center'|'All games'|'Creative Studio'|'FAQ'|'About Ìdíléwa'|'Pricing'/);
  assert.match(appMenu, /label: 'Heritage Library'.*href: '\/heritage-library'/);
  assert.doesNotMatch(appMenu, /label: '(?:Home|Voice Lessons|Code|All games|Creative Studio|FAQ|Pricing|About)'/);
  assert.match(navigationSource, /window\.location\.assign\('\/faq\.html'\)/);
});

test('legacy Heritage paths redirect to the live Heritage Library route', async () => {
  const config = JSON.parse(await readFile(resolve(rootDirectory, 'vercel.json'), 'utf8'));
  const oldShortPath = config.redirects.find(({ source }) => source === '/heritage');
  const oldQueryPath = config.redirects.find(({ has }) => (
    has?.some(({ type, key, value }) => type === 'query' && key === 'view' && value === 'heritageLab')
  ));

  assert.equal(oldShortPath?.destination, '/heritage-library');
  assert.equal(oldQueryPath?.destination, '/heritage-library');
});

test('legacy learning URLs open their matching standalone views', async () => {
  const languages = transformEntry('languages.html');

  assert.ok(languages.includes('location.replace("/?view=academy")'));
  assert.ok(languages.includes('<a href="/?view=academy">'));
});

test('the legacy Kids Arcade route opens the shared Code Playground catalogue', async () => {
  const kids = await readFile(resolve(rootDirectory, 'kids.html'), 'utf8');
  const transformed = transformEntry('kids.html', kids);

  assert.match(transformed, /location\.replace\("\/\?view=codeLab#all-coding-games"\)/);
  assert.match(transformed, /href="\/\?view=codeLab#all-coding-games"/);
});

test('native entry pages retain their app and return home or voice links to canonical pages', async () => {
  for (const filename of [
    'ai-conversation.html',
    'auth-callback.html',
    'about.html',
    'consent.html',
    'educator-portal.html',
    'faq.html',
    'heritage-library.html',
    'login.html',
    'parents.html',
    'oral_genre.html',
    'oriki.html',
    'owe.html',
    'owe_add.html',
    'owe_detail.html',
    'owe_story.html',
    'owe_reflection.html',
    'tutor.html',
    'trainer.html',
    'voice_lessons.html',
    'voices.html',
  ]) {
    const source = await readFile(resolve(rootDirectory, filename), 'utf8');
    const transformed = transformEntry(filename, source);
    const closingHead = source.toLowerCase().lastIndexOf('</head>');
    if (!['about.html', 'tutor.html'].includes(filename)) {
      assert.ok(transformed.startsWith(source.slice(0, closingHead)), filename);
      const closingBody = source.toLowerCase().lastIndexOf('</body>');
      assert.ok(transformed.includes(source.slice(closingHead, closingBody)), filename);
      assert.ok(transformed.endsWith(source.slice(closingBody)), filename);
    }
    assert.match(transformed, /event\.stopImmediatePropagation\(\)/, filename);
    assert.match(transformed, /src="\/src\/siteFooter\.js"/, filename);
    assertSupportAssistant(transformed);
    if (filename === 'ai-conversation.html') {
      assert.equal((transformed.match(/src="\/src\/siteFooter\.js"/g) || []).length, 1);
    }
    assert.match(transformed, /location\.assign\(link\.getAttribute\('href'\) === '#\/index' \? '\/' : '\/voice_lessons\.html'\)/, filename);
    if (filename === 'tutor.html') {
      assert.match(transformed, /href = '\/educator-portal\.html#\/tutor-signup'/);
      assert.match(transformed, /link\.textContent = 'Secure Tutor Sign-up'/);
      assert.match(transformed, /id="idilewa-tutor-accessibility-overrides"/);
      assert.match(transformed, /href="\/\?view=codeLab#all-coding-games">All games/);
    }
    if (filename === 'about.html') {
      assert.match(transformed, /href="\/\?view=academy"/);
      assert.match(transformed, /href="\/development-center\.html"/);
      assert.match(transformed, /href="\/heritage-library"/);
      assert.doesNotMatch(transformed, /href="\/\?view=heritageLab"/);
      assert.match(transformed, /<div class="hero-art"><img src="\/assets\/page-about-1\.jpg"/);
      assert.match(transformed, /fetchpriority="high"/);
      assert.match(transformed, /alt="A grandparent and child sharing an African language learning book"/);
      assert.doesNotMatch(transformed, /href="https:\/\/idilewa\.com/);
      assert.match(transformed, /idilewa-about-header-navigation/);
      assert.match(transformed, /<nav id="nav" class="desktop-nav" aria-label="Main navigation"><a href="\/">Home<\/a><a href="\/voice_lessons\.html">Voice Lessons<\/a><a href="\/development-center\.html">Code<\/a><\/nav>/);
      assert.match(transformed, /#nav\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
      assert.match(transformed, /#menu\{display:inline-flex!important/);
      assert.match(transformed, /document\.querySelector\('\.drawer-nav'\)/);
      assert.match(transformed, /data-idilewa-route/);
      assert.match(transformed, /id: 'about-nav-explore'/);
      assert.match(transformed, /id: 'about-nav-family'/);
      assert.match(transformed, /About page has a navigation link that is not assigned to a menu group/);
    }
  }
});

test('standalone demo pages preserve their supplied HTML without app transforms', async () => {
  for (const filename of [
    'family-tasks.html',
    'mathematics-champions.html',
    'onboarding.html',
  ]) {
    const source = await readFile(resolve(rootDirectory, filename), 'utf8');
    assert.equal(transformEntry(filename, source), source, filename);
  }
});

test('oral tradition routes open the app renderers instead of redirecting to the homepage preview', async () => {
  for (const route of ['oral_genre', 'oriki', 'owe', 'owe_add', 'owe_detail', 'owe_story', 'owe_reflection']) {
    const source = await readFile(resolve(rootDirectory, `${route}.html`), 'utf8');
    const transformed = transformEntry(`${route}.html`, source);

    assert.match(transformed, /data-default-route=/, route);
    assert.match(transformed, /src="\.\/app\.js"/, route);
    assert.doesNotMatch(transformed, /location\.replace\(/, route);
  }
});

test('Creative Studio links back to Home and Code Playground and hardens local project imports', async () => {
  const source = await readFile(resolve(rootDirectory, 'creative-studio.html'), 'utf8');
  const transformed = transformEntry('creative-studio.html', source);

  assert.match(transformed, /<title>Creative Studio \| Ìdíléwa<\/title>/);
  assert.match(transformed, /href="\/">Home<\/a>/);
  assert.match(transformed, /href="\/development-center\.html">Development Center<\/a>/);
  assert.match(transformed, /id="studioMenuToggle" type="button" aria-expanded="false" aria-controls="studioNavigationMenu"/);
  assert.match(transformed, /id="studioNavigationMenu" role="region" aria-label="Creative Studio and site navigation" hidden/);
  assert.match(transformed, /<h2 id="studioToolsLabel">Creative Studio<\/h2>\s*<nav class="tabs" id="tabs" aria-label="Creative Studio tools"><\/nav>/);
  assert.match(transformed, /<h2 id="studioPagesLabel">Ìdíléwa pages<\/h2>[\s\S]*<nav class="studio-site-nav" aria-label="Ìdíléwa navigation">/);
  assert.match(transformed, /href="\/\?view=codeLab#all-coding-games">All games<\/a>/);
  assert.match(transformed, /href="\/about\.html">About<\/a>/);
  assert.match(transformed, /href="\/tutor\.html">Tutorship<\/a>/);
  assert.match(transformed, /src="\/src\/creativeStudioPage\.js"/);
  assert.match(transformed, /src="\/src\/siteFooter\.js"/);
  assert.match(transformed, /idilewaCreativeStudioBridge/);
  assertSupportAssistant(transformed);
});

test('pricing, payment, and child signup use their standalone page scripts', async () => {
  const source = await readFile(resolve(rootDirectory, 'pricing.html'), 'utf8');
  const transformed = transformEntry('pricing.html', source);

  assert.match(transformed, /src="\/src\/pricingPage\.js"/);
  assert.doesNotMatch(transformed, /src="\.\/app\.js"/);
  assertSupportAssistant(transformed);
  for (const [filename, script] of [['payment.html', '/src/paymentPage.js']]) {
    const page = await readFile(resolve(rootDirectory, filename), 'utf8');
    assert.equal(transformEntry(filename, page), page);
    assert.match(page, new RegExp(`src="${script.replaceAll('/', '\\/')}"`));
    assert.match(page, /<img class="payment-hero-image" src="\/assets\/payment-hero\.png" alt="Three children with a secure-payment shield">/);
    assert.match(page, /<h1>Complete your<br><span class="greenText">payment<\/span><\/h1>/);
    assert.match(page, /id="stripePaymentMount"/);
    assert.match(page, /id="paymentMethodGuide"/);
    for (const method of ['card', 'link', 'bank', 'other']) {
      assert.match(page, new RegExp(`data-payment-method="${method}"`));
    }
  }
  const childSignup = await readFile(resolve(rootDirectory, 'kids-signup.html'), 'utf8');
  assert.match(childSignup, /src="\/src\/authDialogLoader\.js"/);
  assert.match(childSignup, /data-auth-role="child"/);
  assert.doesNotMatch(childSignup, /<form[^>]*action="\/api\/guardian\/children"/);
});

test('payment method tabs show their own steps and stay clickable for every visitor', async () => {
  const source = await readFile(resolve(rootDirectory, 'src/paymentPage.js'), 'utf8');

  assert.match(source, /function renderMethodGuide\(\)/);
  assert.match(source, /const PAYMENT_METHODS = \{[\s\S]*?card: \{[\s\S]*?title: 'Card Details'/);
  assert.match(source, /link: \{[\s\S]*?title: 'Stripe to Stripe'/);
  assert.match(source, /bank: \{[\s\S]*?title: 'Bank Transfer'/);
  assert.match(source, /other: \{[\s\S]*?title: 'Other Payment Methods'/);
  for (const step of [
    'Enter your card number, expiry date, security code and billing address in the secure box below.',
    'In the secure box below, enter the email linked to Stripe and follow the prompts to use your saved card or add a new one.',
    'In the secure box below, choose your bank and follow the prompts to sign in to your bank.',
    'In the secure box below, choose Card, Stripe or Bank. The fields change to match your choice.',
  ]) {
    assert.ok(source.includes(step), step);
  }
  assert.match(source, /selectPaymentMethod\(tab\.dataset\.paymentMethod\)/);
  assert.doesNotMatch(source, /if \(!parentReady\) \{\s*showStatus\('Sign in with a verified parent account to choose a payment method\.'/);
  assert.match(source, /function clearStripeForm\(\)/);
  assert.match(source, /paymentMethodGuide\?\.addEventListener\('click'/);
});

test('public FAQ and pricing pages keep the primary destinations and grouped site directory', async () => {
  const faq = await readFile(resolve(rootDirectory, 'faq.html'), 'utf8');
  const pricing = await readFile(resolve(rootDirectory, 'pricing.html'), 'utf8');

  for (const html of [faq, pricing]) {
    assert.match(html, /href="\/">Home<\/a>/);
    assert.match(html, /href="\/voice_lessons\.html">Voice Lessons<\/a>/);
    assert.match(html, /href="\/development-center\.html">Code<\/a>/);
    assert.match(html, /href="\/heritage-library">Heritage Library<\/a>/);
    assert.doesNotMatch(html, /href="\/\?view=heritageLab"/);
  }
  assert.match(faq, /aria-label="All site pages"/);
  assert.match(faq, /aria-labelledby="faqLearnLinks"/);
  assert.match(faq, /aria-labelledby="faqCreateLinks"/);
  assert.match(faq, /aria-labelledby="faqFamilyLinks"/);
  assert.match(pricing, /id="pricingMenuToggle" type="button" aria-expanded="false" aria-controls="pricingMenu"/);
  assert.match(pricing, /id="pricingMenu" aria-label="All site pages" hidden/);
  assert.match(pricing, /aria-labelledby="pricingLearnLinks"/);
  assert.match(pricing, /aria-labelledby="pricingCreateLinks"/);
  assert.match(pricing, /aria-labelledby="pricingFamilyLinks"/);
  assert.match(pricing, /event\.key === 'Escape'/);
});

test('the supplied editor route stays intact and the milestone route receives account-sync hooks', async () => {
  const editor = await readFile(resolve(rootDirectory, 'development-center.html'), 'utf8');
  const milestone = await readFile(resolve(rootDirectory, 'milestone-achievement.html'), 'utf8');
  const transformedEditor = transformEntry('development-center.html', editor);
  const transformedMilestone = transformEntry('milestone-achievement.html', milestone);

  const withoutAssistant = transformedEditor.replace(
    /<script\s+type="module"\s+src="\/src\/supportAssistant\.js"><\/script>/,
    '',
  );
  assert.equal(withoutAssistant, editor);
  assert.match(transformedEditor, /src="\/src\/development-center\/main\.tsx"/);
  assertSupportAssistant(transformedEditor);
  assert.equal(transformEntry('development-center.html', transformedEditor), transformedEditor);
  assert.match(transformedMilestone, /idilewa-milestone-progress-bridge/);
  assert.match(transformedMilestone, /src="\/src\/milestoneAchievementProgress\.js"/);
  assertSupportAssistant(transformedMilestone);
});

test('every built HTML entry except the homepage points to the standalone app', async () => {
  const files = await readdir(rootDirectory);
  const pages = files.filter((file) => file.endsWith('.html') && file !== 'index.html');
  const nativePages = new Set([
    'ai-conversation.html',
    'auth-callback.html',
    'about.html',
    'development-center.html',
    'milestone-achievement.html',
    'mathematics-champions.html',
    'consent.html',
    'creative-studio.html',
    'educator-portal.html',
    'faq.html',
    'family-tasks.html',
    'heritage-library.html',
    'login.html',
    'parents.html',
    'kids-signup.html',
    'lesson-room.html',
    'onboarding.html',
    'payment.html',
    'pricing.html',
    'oral_genre.html',
    'oriki.html',
    'owe.html',
    'owe_add.html',
    'owe_detail.html',
    'owe_story.html',
    'owe_reflection.html',
    'tutor.html',
    'trainer.html',
    'voice_lessons.html',
    'voices.html',
  ]);

  assert.ok(pages.length > 0);
  for (const filename of pages) {
    if (nativePages.has(filename)) continue;
    const redirect = transformEntry(filename);
    assert.match(redirect, /Continue to Ìdíléwa Language Academy/, filename);
    assert.match(redirect, /location\.replace\(/, filename);
  }
});

test('the retired standalone parent dashboard is not included in the project or build', async () => {
  const files = await readdir(rootDirectory);
  const config = await readFile(resolve(rootDirectory, 'vite.config.js'), 'utf8');

  assert.equal(files.includes('parent-dashboard.html'), false);
  assert.doesNotMatch(config, /'parent-dashboard'/);
});
