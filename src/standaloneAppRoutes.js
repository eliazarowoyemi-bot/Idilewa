import { basename, resolve } from 'path';

const routeViews = {
  'ai-conversation': 'aiChat',
  course: 'learning',
  languages: 'academy',
  lesson: 'learning',
  'heritage-library': 'heritageLab',
  oral_genre: 'heritageLab',
  oriki: 'heritageLab',
  owe: 'heritageLab',
  owe_add: 'heritageLab',
  owe_detail: 'heritageLab',
  owe_story: 'heritageLab',
  owe_reflection: 'heritageLab',
  trainer: 'learning',
  voices: 'learning',
  voice_lessons: 'learning',
};

const validViews = new Set([
  'academy',
  'aiChat',
  'codeLab',
  'heritageLab',
  'home',
  'learning',
  'progress',
  'studio',
]);

const nativeAppPages = new Set([
  'ai-conversation',
  'auth-callback',
  'onboarding',
  'about',
  'creative-studio',
  'educator-portal',
  'faq',
  'family-tasks',
  'guardian-connection',
  'learner-login',
  'learner-portal',
  'login',
  'parents',
  'heritage-library',
  'oral_genre',
  'oriki',
  'owe',
  'owe_add',
  'owe_detail',
  'owe_story',
  'owe_reflection',
  'trainer',
  'tutor-login',
  'tutor-signup',
  'tutor-verification',
  'tutor-workspace',
  'voice_lessons',
  'voices',
]);

export const standalonePages = new Set([
  'courses',
  'family-tasks',
  'journey',
  'lesson-recordings',
  'lesson-room',
  'mathematics-champions',
  'onboarding',
  'privacy',
  'safeguarding',
  'terms',
]);

const footerYearAssignment = 'document.getElementById("footerYear").textContent=new Date().getFullYear();';
const siteFooterBootstrap = '<script type="module" src="/src/siteFooter.js"></script>';
const legacyLearningBootstrap = `<script>
window.IdilewaLegacyBindings = {
  getState: () => ({ lang, level, age, stage, reverse }),
  data,
  voiceCode,
  setLanguage: (value) => { lang = value; },
  setLevel: (value) => { level = value; },
  setAge: (value) => { age = value; },
  setReverse: (value) => { reverse = value; },
};
</script>
<script type="module">
import { initializeLegacyLearningExperience } from './src/legacyLearningEngine.js';
if (!window.IdilewaLanguageLab) initializeLegacyLearningExperience(window.IdilewaLegacyBindings);
</script>`;
const supportAssistantBootstrap = '<script type="module" src="/src/supportAssistant.js"></script>';
const cookieBannerBootstrap = '<script type="module" src="/src/cookieBanner.js"></script>';
const guardedBilingualRoot = "const root=document.querySelector('.bilingualGame'), sel=root.querySelector(";
const safeBilingualRoot = "const root=document.querySelector('.bilingualGame');if(!root)return;const sel=root.querySelector(";
const escapedBilingualRoot = 'const root=document.querySelector(&#x27;.bilingualGame&#x27;), sel=root.querySelector(';
const safeEscapedBilingualRoot = 'const root=document.querySelector(&#x27;.bilingualGame&#x27;);if(!root)return;const sel=root.querySelector(';
const bilingualRootGuards = [
  [guardedBilingualRoot, safeBilingualRoot],
  [escapedBilingualRoot, safeEscapedBilingualRoot],
];
const nativeAppNavigation = `<script>
(() => {
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a[href="#/index"], a[href="#/voice_lessons"]');
    if (!link) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    location.assign(link.getAttribute('href') === '#/index' ? '/' : '/voice_lessons.html');
  }, true);
})();
</script>`;
const accessibilityStyles = `<style id="idilewa-accessibility-overrides">
.primary,.premium-cta,.idFootBottom button{background:linear-gradient(115deg,#087a2f,#005b2b);color:#fff}
.heroCodeButton{background:linear-gradient(115deg,#006c43,#00583a);color:#fff}
.heroCodeButton:hover,.heroCodeButton:focus-visible{background:#00583a;color:#fff}
.featureTile{color:#334b39!important}
.featureTile .featureSub{color:#3f5145!important}
.artCaption strong,.academy-eyebrow,.academy-vocab small,.idFooter h2,.idFootQuick button:hover,.idFootQuick a:hover{color:#066a32}
.journeyHero .eyebrow{color:#1b6039}
.journeyTitle{background:linear-gradient(100deg,#075e2b,#064a26);color:#fff}
.journeyTitle span{color:#fff;font-size:12px}
.notice,.tutorNote,.tutorLang,.testIntro,.testRole,.testDisclosure{color:#526257}
.tutorChat,.tutorCompose button{background:#006f37;color:#fff}
#discoveryGames button.dgActive,#discoveryGames button.dgPrimary,.game-directory-card button,.fruit-game button.correct{background:#006f37;border-color:#006f37;color:#fff}
.step.active{background:#066f31;color:#fff}
#about-footer p,#about-footer small,#about-footer address,#about-footer .socialNote{color:#4f5f53}
#about-footer .idFootQuick a,#about-footer .idFootQuick button{color:#066a32}
.premium-menu button:hover{background:#e8f3ea;color:#17472a}
.premium-links button:hover,.premium-links button:focus-visible{color:#066a32}
.labBilingual{border-left-width:1px}
.eyebrow,.journeyTitle span,.testRole,.discoverWords small,.premium-brand-copy small,.id-bi-label,.compact-vocabulary .bilingualWords>*{font-size:12px!important}
#discoveryGames .dgPanel{padding:16px}
.premium-auth-link{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 9px;border:1px solid #d5e7d8;border-radius:999px;background:#fff;color:#0b4d2c;font:inherit;font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap;cursor:pointer}
.premium-auth-link:hover{background:#eff8f1;color:#075c2e}
.premium-auth-link:focus-visible{outline:3px solid #087a3e;outline-offset:3px}
.premium-menu a{display:block;padding:10px 12px;border-radius:9px;color:#23452e;font-weight:650;text-decoration:none}
.premium-menu a:hover,.premium-menu a:focus-visible{background:#e8f3ea;color:#17472a}
#progressStatus{min-height:1.5em;margin:10px 0;color:#425c49;font-size:14px}
@media(max-width:980px){.premium-mobile-menu nav .premium-auth-link{width:100%;margin-top:5px}}
@media(max-width:420px){.premium-brand-copy small{display:none}}
</style>`;
const codeLabNavigationStyles = `<style id="idilewa-code-lab-navigation">
#codeLab .labTop{flex-wrap:wrap}
#codeLab .labTop h1{flex:1 1 100%}
#codeLab .labTop a.secondary{text-decoration:none;display:inline-flex;align-items:center;min-height:44px}
</style>`;
const nativeRouteNavigationStyles = `<style id="idilewa-native-route-navigation">
.idilewa-route-nav{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;padding:12px 16px;background:#f4faf5;border-bottom:1px solid #dcebe0}
.idilewa-route-nav a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 12px;border:1px solid #d5e7d8;border-radius:999px;background:#fff;color:#0b4d2c;font-size:14px;font-weight:700;text-decoration:none}
.idilewa-route-nav a:hover{background:#eff8f1;color:#075c2e}
.idilewa-route-nav a:focus-visible{outline:3px solid #087a3e;outline-offset:3px}
@media(max-width:560px){.idilewa-route-nav a{flex:1 1 40%}}
</style>`;
const aboutHeaderNavigationStyles = `<style id="idilewa-about-header-navigation">
#nav{display:flex;align-items:center;gap:clamp(16px,2.4vw,32px)}
#nav a{display:inline-flex;align-items:center;justify-content:center;min-width:0;min-height:44px;font-size:15px;font-weight:650;text-align:center}
#menu{display:inline-flex!important;align-items:center;justify-content:center;gap:8px;min-width:88px;min-height:44px}
.drawer-nav{left:14px;right:14px;width:auto;max-width:320px;margin-left:auto}
.drawer-nav-group{display:grid;gap:2px}
.drawer-nav-group h2{margin:8px 10px 0;color:#526459;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.drawer-nav .btn{color:#fff}
@media(max-width:980px){
  header{flex-wrap:wrap;gap:10px 14px}
  #nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));order:3;flex:1 1 100%;width:100%;gap:4px}
  #nav a{padding:7px 4px;font-size:clamp(12px,3vw,14px);line-height:1.2}
}
</style>`;

function insertAfterClosingElement(html, tagName, content, message) {
  const closingTag = `</${tagName}>`;
  const index = html.toLowerCase().indexOf(closingTag);
  if (index === -1) throw new Error(message);
  const insertionPoint = index + closingTag.length;
  return html.slice(0, insertionPoint).concat(content, html.slice(insertionPoint));
}

function appendRouteNavigation(html, route) {
  const links = route === 'tutor'
    ? [
      ['/', 'Academy'],
      ['/about.html', 'About'],
      ['/?view=codeLab#all-coding-games', 'All games'],
      ['/parents.html#/parent-login', 'Parent sign in'],
      ['/parents.html#/parent-signup', 'Family account'],
    ]
    : null;
  if (!links) return html;
  const navigation = `<nav class="idilewa-route-nav" aria-label="More Ìdíléwa pages">${links
    .map(([href, label]) => `<a href="${href}">${label}</a>`)
    .join('')}</nav>`;
  return insertAfterClosingElement(
    html,
    'header',
    navigation,
    `The ${route} page is missing its header.`,
  );
}

function transformAboutHtml(html) {
  const destinations = [
    ['https://idilewa.com/academy', '/?view=academy'],
    ['https://idilewa.com/code', '/development-center.html'],
    ['https://idilewa.com/heritage', '/heritage-library'],
    ['https://idilewa.com/login', '/parents.html#/parent-login'],
    ['https://idilewa.com/signup', '/parents.html#/parent-signup'],
    ['https://idilewa.com', '/'],
  ];
  const heroPattern = /<div class="hero-art"[^>]*>[\s\S]*?<\/div>/;
  if (!heroPattern.test(html)) {
    throw new Error('About page is missing its hero image container.');
  }
  let transformed = html.replace(
    heroPattern,
    '<div class="hero-art"><img src="/assets/aistudio/v5-scene-heritage-beads-480_7884b8f0.webp" srcset="/assets/aistudio/v5-scene-heritage-beads-480_7884b8f0.webp 480w, /assets/aistudio/v5-scene-heritage-beads_7884b8f0.webp 626w" sizes="(max-width: 800px) 100vw, 560px" alt="A mother and daughter threading a beaded bracelet together in a sunlit courtyard" width="626" height="619" fetchpriority="high" decoding="async"></div>',
  );
  const closingHeadIndex = transformed.toLowerCase().lastIndexOf('</head>');
  if (closingHeadIndex === -1) throw new Error('About page is missing its closing head tag.');
  transformed = transformed.slice(0, closingHeadIndex)
    .concat(`<style id="idilewa-about-hero-photo">
.hero-art{padding:0;overflow:hidden}
.hero-art img{display:block;width:100%;height:100%;min-height:340px;aspect-ratio:626/619;object-fit:cover;object-position:center}
@media(max-width:800px){.hero-art img{min-height:250px}}
</style>`, transformed.slice(closingHeadIndex));
  for (const [source, destination] of destinations) {
    transformed = transformed.replaceAll(`href="${source}"`, `href="${destination}"`);
  }
  const primaryNavigationPattern = /<nav id="nav" class="desktop-nav"[^>]*>[\s\S]*?<\/nav>/i;
  if (!primaryNavigationPattern.test(transformed)) {
    throw new Error('About page is missing its primary navigation.');
  }
  transformed = transformed.replace(
    primaryNavigationPattern,
    '<nav id="nav" class="desktop-nav" aria-label="Main navigation"><a href="/">Home</a><a href="/voice_lessons.html">Voice Lessons</a><a href="/development-center.html">Code</a></nav>',
  );
  return transformed;
}

const milestoneStorageBootstrap = `<script id="idilewa-milestone-storage-bootstrap">
(() => {
  const progressKey = 'idilewa-v25-progress';
  const nativeSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    let storedValue = value;
    let detail = null;
    if (key === progressKey) {
      const savedAt = Date.now();
      storedValue = JSON.stringify({ ...JSON.parse(String(value)), savedAt });
      detail = { value: storedValue, savedAt };
    }
    nativeSetItem.call(this, key, storedValue);
    if (detail) window.dispatchEvent(new CustomEvent('idilewa:milestone-progress-saved', { detail }));
  };
})();
</script>`;

function transformMilestoneAchievementHtml(html) {
  const closingHeadIndex = html.toLowerCase().lastIndexOf('</head>');
  const closingBodyIndex = html.toLowerCase().lastIndexOf('</body>');
  if (closingHeadIndex === -1 || closingBodyIndex === -1 || closingBodyIndex < closingHeadIndex) {
    throw new Error('Moral Champions is missing its document boundary tags.');
  }
  const withStorageBootstrap = html.slice(0, closingHeadIndex)
    .concat(milestoneStorageBootstrap, html.slice(closingHeadIndex));
  const adjustedBodyIndex = withStorageBootstrap.toLowerCase().lastIndexOf('</body>');
  const bridge = `<script id="idilewa-milestone-progress-bridge">
window.idilewaMilestoneProgress = {
  read: () => state,
  apply: (progress, persist = true) => {
    state = { ...state, ...progress, seen: { ...progress.seen }, recent: [...progress.recent] };
    if (persist) save();
    if (active) render();
  }
};
</script>
<script type="module" src="/src/milestoneAchievementProgress.js"></script>`;
  return withStorageBootstrap.slice(0, adjustedBodyIndex)
    .concat(bridge, withStorageBootstrap.slice(adjustedBodyIndex));
}

function guardBilingualGame(html) {
  for (const [unguarded, guarded] of bilingualRootGuards) {
    if (html.includes(guarded)) return html;
    if (html.includes(unguarded)) return html.replaceAll(unguarded, guarded);
  }
  throw new Error('Standalone app is missing the expected embedded bilingual-game script.');
}

function renderRouteRedirect(routeName) {
  const view = routeViews[routeName] ?? 'home';
  const target = routeName === 'kids'
    ? '/?view=codeLab#all-coding-games'
    : `/?view=${encodeURIComponent(view)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="refresh" content="0;url=${target}">
    <title>Ìdíléwa Language Academy</title>
    <script>location.replace(${JSON.stringify(target)});</script>
  </head>
  <body><p><a href="${target}">Continue to Ìdíléwa Language Academy</a></p></body>
</html>`;
}

function transformNativeAppHtml(html, route) {
  const tutorAccessibilityStyles = route === 'tutor'
    ? `<style id="idilewa-tutor-accessibility-overrides">
.primary,#messageTutor,#nextStep,.top nav button.active{background:#006b39!important;color:#fff!important}
.eyebrow,h1 span{color:#006b39!important}
.muted{color:#526257!important}
</style>`
    : '';
  const tutorPortalNavigation = route === 'tutor'
    ? `<script>
document.addEventListener('DOMContentLoaded', () => {
  const nav = document.getElementById('nav');
  if (!nav) throw new Error('Tutor page is missing its navigation container.');
  if (nav.querySelector('[data-idilewa-educator-portal]')) return;
  const link = document.createElement('a');
  link.href = '/educator-portal.html#/tutor-signup';
  link.className = 'ghost';
  link.dataset.idilewaEducatorPortal = 'true';
  link.textContent = 'Secure Tutor Sign-up';
  nav.append(link);
});
</script>`
    : '';
  const aboutNavigation = route === 'about'
    ? `<script>
document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('.drawer-nav');
  if (!nav) throw new Error('About page is missing its navigation drawer.');
  const links = [
    ['/ai-conversation.html', 'AI Conversation'],
    ['/tutor-login.html', 'Tutorship'],
    ['/family-tasks.html', 'Family tasks'],
  ];
  for (const [href, label] of links) {
    const key = href.slice(1).replaceAll('/', '-');
    if (nav.querySelector('[data-idilewa-route="' + key + '"]')) continue;
    const link = document.createElement('a');
    link.href = href;
    link.dataset.idilewaRoute = key;
    link.textContent = label;
    nav.append(link);
  }
  const groups = [
    { id: 'about-nav-explore', label: 'Explore', hrefs: ['/heritage-library', '/ai-conversation.html'] },
    { id: 'about-nav-family', label: 'Family', hrefs: ['/tutor-login.html', '/family-tasks.html', '/parents.html#/parent-login', '/parents.html#/parent-signup'] }
  ];
  const primaryDestinations = new Set(['/', '/?view=academy', '/development-center.html', '#about']);
  const linksInDrawer = [...nav.querySelectorAll(':scope > a')]
    .filter((link) => !primaryDestinations.has(link.getAttribute('href')));
  const sections = groups.map((group) => {
    const section = document.createElement('section');
    section.className = 'drawer-nav-group';
    section.setAttribute('aria-labelledby', group.id);
    const heading = document.createElement('h2');
    heading.id = group.id;
    heading.textContent = group.label;
    section.append(heading);
    for (const link of linksInDrawer) {
      if (group.hrefs.includes(link.getAttribute('href'))) section.append(link);
    }
    return section;
  });
  if (linksInDrawer.some((link) => link.parentElement === nav)) {
    throw new Error('About page has a navigation link that is not assigned to a menu group.');
  }
  nav.replaceChildren(nav.querySelector('.drawer-nav-header'), ...sections);
});
</script>`
    : '';
  const routeNavigation = appendRouteNavigation(html, route);
  const closingHeadIndex = routeNavigation.toLowerCase().lastIndexOf('</head>');
  if (closingHeadIndex === -1) {
    throw new Error('Native app page is missing its closing head tag.');
  }
  const styles = ['kids', 'tutor'].includes(route)
    ? nativeRouteNavigationStyles
    : route === 'about'
      ? aboutHeaderNavigationStyles
      : '';
  const withHeadContent = routeNavigation.slice(0, closingHeadIndex)
    .concat(styles, tutorAccessibilityStyles, tutorPortalNavigation, aboutNavigation, nativeAppNavigation, routeNavigation.slice(closingHeadIndex));
  const closingBodyIndex = withHeadContent.toLowerCase().lastIndexOf('</body>');
  if (closingBodyIndex === -1) {
    throw new Error('Native app page is missing its closing body tag.');
  }
  return withHeadContent.slice(0, closingBodyIndex)
    .concat(siteFooterBootstrap, withHeadContent.slice(closingBodyIndex));
}

function transformCreativeStudioHtml(html) {
  const title = '<title>Creative Studio | Ìdíléwa</title>';
  const navigation = `<nav class="studio-site-nav" aria-label="Ìdíléwa navigation">
    <a href="/">Home</a>
    <a href="/development-center.html">Development Center</a>
    <a href="/?view=codeLab#all-coding-games">All games</a>
    <a href="/about.html">About</a>
    <a href="/tutor-login.html">Tutorship</a>
  </nav>`;
  const menu = `<button class="studio-menu-toggle" id="studioMenuToggle" type="button" aria-expanded="false" aria-controls="studioNavigationMenu">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path></svg>
    <span>Menu</span>
  </button>
  <div class="studio-menu-panel" id="studioNavigationMenu" role="region" aria-label="Creative Studio and site navigation" hidden>
    <section class="studio-menu-group" aria-labelledby="studioToolsLabel">
      <h2 id="studioToolsLabel">Creative Studio</h2>
      <nav class="tabs" id="tabs" aria-label="Creative Studio tools"></nav>
    </section>
    <section class="studio-menu-group" aria-labelledby="studioPagesLabel">
      <h2 id="studioPagesLabel">Ìdíléwa pages</h2>
      ${navigation}
    </section>
  </div>`;
  const navigationStyles = `<style id="idilewa-creative-studio-navigation">
.top{position:relative;z-index:20}
.studio-menu-toggle{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:44px;padding:9px 14px;border:1px solid var(--line);border-radius:11px;background:#fff;color:var(--ink);font-weight:700}
.studio-menu-toggle:hover{border-color:var(--g)}
.studio-menu-toggle:focus-visible,.studio-menu-panel :focus-visible{outline:3px solid var(--g);outline-offset:3px}
.studio-menu-toggle svg{width:20px;height:20px;flex:none}
.studio-menu-panel{position:absolute;top:calc(100% + 6px);right:12px;z-index:60;width:min(520px,calc(100vw - 24px));max-height:min(76vh,640px);overflow:auto;padding:20px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 12px 30px #163a2830}
.studio-menu-panel[hidden]{display:none}
.studio-menu-group+.studio-menu-group{margin-top:20px;padding-top:18px;border-top:1px solid var(--line)}
.studio-menu-group h2{margin:0 0 10px;color:var(--ink);font-size:14px}
.studio-menu-panel .tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;width:100%;min-width:0;flex:none;order:0;overflow:visible;flex-wrap:wrap}
.studio-menu-panel .tabs button{width:100%;min-height:44px;padding:10px 12px;border:1px solid var(--line);text-align:left;white-space:normal}
.studio-menu-panel .studio-site-nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.studio-menu-panel .studio-site-nav a{display:flex;min-height:44px;align-items:center;justify-content:flex-start;padding:8px 11px;border:1px solid var(--line);border-radius:11px;background:#fff;color:var(--ink);font-weight:650;text-align:left;text-decoration:none}
.studio-menu-panel .studio-site-nav a:hover{border-color:var(--g);text-decoration:underline;text-underline-offset:3px}
.studio-menu-panel .studio-site-nav a:focus-visible{outline:3px solid var(--g);outline-offset:3px}
</style>`;
  const mobileStyles = `<style id="idilewa-creative-studio-mobile">
@media (max-width:640px){
/* Header: brand and menu share the first line, actions become one compact row. */
.top{padding:8px 10px;gap:8px;align-items:center}
.top .brand{font-size:16px;line-height:1.15;min-width:0}
.top .brand small{font-size:9px;letter-spacing:.6px;margin-top:2px}
.studio-menu-toggle{margin-left:auto;min-height:44px;padding:7px 12px;font-size:13px}
body:not(.id-app) .top .actions{order:3;flex:1 0 100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
body:not(.id-app) .top .actions button{width:auto;min-height:44px;padding:0 4px;border-width:1px;border-radius:11px;box-shadow:none;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* The promise line stays, but as one calm sentence instead of a block. */
.banner{padding:6px 12px;font-size:11px;line-height:1.45;color:#3f6350;background:#eff8f2;border-bottom:1px solid #dbe8df}
body:has(.layout:not(.hidden)) .banner{display:none}
/* Welcome */
.welcome{margin:0;padding:10px 10px 0;max-width:none}
.hero{padding:18px 16px;border-radius:16px;background:linear-gradient(150deg,#0f4a2b,#1c7a45);box-shadow:0 10px 26px #163a281f}
.hero h1{font-size:23px;line-height:1.16;letter-spacing:-.02em}
.hero p{margin:8px 0 0;font-size:14px;line-height:1.45;color:rgba(255,255,255,.88)}
.hero .row{margin-top:12px;gap:8px;align-items:center}
.hero .row>span{font-size:12px;font-weight:700;color:rgba(255,255,255,.86)}
.hero select{min-height:44px;font-size:16px;padding:0 10px;border-radius:11px;border:0;background:#fff;color:#12301f;box-shadow:0 2px 8px #00000029}
/* Cards become compact rows: mark on the left, title and promise on the right. */
.cards{grid-template-columns:1fr;gap:8px;margin-top:10px}
.card{display:grid;grid-template-columns:30px minmax(0,1fr);align-items:center;column-gap:10px;row-gap:1px;min-height:0;padding:12px 14px;border-radius:14px;text-align:left;font-size:12.5px;line-height:1.35;color:#5c7165}
.card .emoji{grid-row:1/span 2;display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:11px;background:#eef8f1;font-size:18px;line-height:1}
.card strong{grid-column:2;margin:0;font-size:15px;line-height:1.2;color:#12301f}
.card:active{transform:scale(.995)}
#welcome:not(.hidden)~.mobileTools{display:none}
.mobileTools{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 10px 0}
.mobileTools button{min-height:44px;font-size:13px}
/* The paint canvas keeps its 1000x650 shape, so the sheet fills its card. */
.canvaswrap:has(#paint:not(.hidden)){height:auto;min-height:0;aspect-ratio:1000/650}
.canvaswrap:has(#paint:not(.hidden)) #paint{width:100%;height:100%}
#app{padding-bottom:calc(6px + env(safe-area-inset-bottom))}
}
</style>`;

  const bridge = `<script>
window.idilewaCreativeStudioBridge = {
  importScene(state, importedCamera, importedDialogue) {
    sceneCheckpoint();
    sceneRestore(JSON.stringify(state));
    camera = importedCamera;
    dialogue = importedDialogue;
    sceneRefresh();
    draw3D();
    queueSceneAutosave();
  },
  setMotion(motion) {
    sceneMotion114 = motion.sceneMotion114;
    sceneSpeed114 = motion.sceneSpeed114;
    sceneAmount114 = motion.sceneAmount114;
    studioScenePlaybackControls114();
  }
};
</script>
<script type="module" src="/src/creativeStudioPage.js"></script>`;
  const actionsMarker = '<div class="actions">';
  const tabsMarker = '<nav class="tabs" id="tabs"></nav>';
  const titlePattern = /<title>[^<]*<\/title>/i;
  const bodyMarker = '</body>';

  if (!titlePattern.test(html) || !html.includes(actionsMarker) || !html.includes(tabsMarker) || !html.toLowerCase().includes(bodyMarker)) {
    throw new Error('Creative Studio is missing a required document landmark.');
  }

  const titled = html.replace(titlePattern, title);
  const withTabsRemoved = titled.replace(tabsMarker, '');
  const withNavigation = withTabsRemoved.replace(actionsMarker, `${menu}${actionsMarker}`);
  const closingHeadIndex = withNavigation.toLowerCase().lastIndexOf('</head>');
  const closingBodyIndex = withNavigation.toLowerCase().lastIndexOf(bodyMarker);
  if (closingHeadIndex === -1 || closingBodyIndex === -1) {
    throw new Error('Creative Studio is missing its document boundaries.');
  }

  const styled = withNavigation.slice(0, closingHeadIndex)
    .concat(navigationStyles, mobileStyles, withNavigation.slice(closingHeadIndex));
  const adjustedBodyIndex = styled.toLowerCase().lastIndexOf(bodyMarker);
  return styled.slice(0, adjustedBodyIndex)
    .concat(bridge, styled.slice(adjustedBodyIndex));
}

const homepagePrimaryNavigation = `<nav aria-label="Main navigation" class="id-nav__links">
  <div class="id-nav__dropdown" data-id-dropdown>
    <div class="id-nav__category">
      <a class="id-nav__link id-nav__category-link" data-id-primary="home" href="/">Home</a>
      <button aria-controls="idHomeMenu" aria-expanded="false" aria-label="Open Home pages" class="id-nav__link id-nav__trigger id-nav__disclosure" type="button">
        <svg aria-hidden="true" class="id-chevron" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
      </button>
    </div>
    <div class="id-nav__menu" data-open="false" id="idHomeMenu">
      <a href="/about.html">About Ìdíléwa</a>
      <a href="/faq.html">FAQ</a>
      <a href="/pricing.html">Pricing</a>
    </div>
  </div>
  <div class="id-nav__dropdown" data-id-dropdown>
    <div class="id-nav__category">
      <a class="id-nav__link id-nav__category-link" data-id-primary="voiceLessons" href="/voice_lessons.html">Voice Lessons</a>
      <button aria-controls="idVoiceLessonsMenu" aria-expanded="false" aria-label="Open Voice Lessons pages" class="id-nav__link id-nav__trigger id-nav__disclosure" type="button">
        <svg aria-hidden="true" class="id-chevron" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
      </button>
    </div>
    <div class="id-nav__menu" data-open="false" id="idVoiceLessonsMenu">
      <a href="/voice_lessons.html">Voice Lessons</a>
      <a href="/?view=academy">Language Academy</a>
      <a href="/?view=studio">Translate &amp; Listen</a>
      <a href="/tutor-login.html">Live Tutors</a>
    </div>
  </div>
  <div class="id-nav__dropdown" data-id-dropdown>
    <div class="id-nav__category">
      <a class="id-nav__link id-nav__category-link" data-id-primary="code" href="/development-center.html">Code</a>
      <button aria-controls="idCodeMenu" aria-expanded="false" aria-label="Open Code pages" class="id-nav__link id-nav__trigger id-nav__disclosure" type="button">
        <svg aria-hidden="true" class="id-chevron" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>
      </button>
    </div>
    <div class="id-nav__menu" data-open="false" id="idCodeMenu">
      <a href="/development-center.html">Development Center</a>
      <a href="/?view=codeLab#all-coding-games">All games</a>
      <a href="/creative-studio.html">Creative Studio</a>
    </div>
  </div>
</nav>`;

function replaceHomepagePrimaryNavigation(html) {
  const navigationPattern = /<nav aria-label="Main [Nn]avigation" class="id-nav__links">[\s\S]*?<\/nav>/;
  if (!navigationPattern.test(html)) {
    throw new Error('Standalone app is missing the expected primary navigation.');
  }
  return html.replace(navigationPattern, homepagePrimaryNavigation);
}

function transformAppHtml(html) {
  if (!html.includes(footerYearAssignment)) {
    throw new Error('Standalone app is missing the expected optional footer-year script.');
  }
  if (!html.includes('<h3>Source</h3>')) {
    throw new Error('Standalone app is missing the expected translation source heading.');
  }
  const codeLabHeader = `<div class="labTop"><h1>💻 Code Playground</h1><button class="secondary" onclick="go('home')">← Home</button></div>`;
  const codeLabHeaderWithStudio = `<div class="labTop"><h1>💻 Code Playground</h1><a class="secondary" href="/creative-studio.html">🎨 Creative Studio</a><button class="secondary" onclick="go('home')">← Home</button></div>`;
  if (!html.includes(codeLabHeader)) {
    throw new Error('Standalone app is missing the expected Code Playground navigation.');
  }

  const viewBootstrap = `<script>
(() => {
    const search = new URLSearchParams(location.search);
    const view = search.get('view');
  const nativeGo = window.go;
  if (typeof nativeGo === 'function') {
    window.go = (id, ...args) => {
      // The homepage app shell keeps Tutor and Heritage Stories in its own
      // tab views; standalone pages still redirect when the shell is absent.
      if (!window.__idAppShell) {
        if (id === 'aiChat') {
          location.assign('/ai-conversation.html');
          return;
        }
        if (id === 'heritageLab') {
          location.assign('/heritage-library');
          return;
        }
      }
      return nativeGo(id, ...args);
    };
  }
  const voiceTile = document.querySelector('.featureTile.voice');
  if (voiceTile) voiceTile.onclick = () => location.assign('/voice_lessons.html');
  const addTutorPortalLink = (navigation) => {
    if (!navigation || navigation.querySelector('[data-idilewa-tutor-link]')) return;
    const link = document.createElement('a');
    link.href = '/tutor-login.html';
    link.className = 'premium-auth-link';
    link.dataset.idilewaTutorLink = 'true';
    link.textContent = 'Tutorship';
    navigation.append(link);
  };
  const addAccountLink = (navigation) => {
    if (!navigation || navigation.querySelector('[data-idilewa-account-link]')) return;
    const link = document.createElement('a');
    link.href = '/parents.html#/parent-login';
    link.className = 'premium-auth-link';
    link.dataset.idilewaAccountLink = 'true';
    link.textContent = 'Sign in';
    navigation.append(link);
  };
  const addCreateAccountLink = (navigation) => {
    if (!navigation || navigation.querySelector('[data-idilewa-create-account-link]')) return;
    const link = document.createElement('a');
    link.href = '/parents.html#/parent-signup';
    link.className = 'premium-auth-link';
    link.dataset.idilewaCreateAccountLink = 'true';
    link.textContent = 'Create account';
    navigation.append(link);
  };
  const addExploreMenu = (navigation) => {
    if (!navigation || navigation.querySelector('[data-idilewa-explore-menu]')) return;
    const menu = document.createElement('div');
    menu.className = 'premium-dropdown';
    menu.dataset.idilewaExploreMenu = 'true';
    menu.innerHTML = '<button type="button" aria-expanded="false">Explore</button><div class="premium-menu"><a href="/?view=codeLab#all-coding-games">All games</a><a href="/creative-studio.html">Creative Studio</a><a href="/about.html">About</a></div>';
    const button = menu.querySelector('button');
    const panel = menu.querySelector('.premium-menu');
    button.addEventListener('click', () => {
      const isOpen = panel.classList.toggle('open');
      button.setAttribute('aria-expanded', String(isOpen));
    });
    navigation.append(menu);
  };
  addTutorPortalLink(document.querySelector('.premium-links'));
  addTutorPortalLink(document.querySelector('.premium-mobile-menu nav'));
  addExploreMenu(document.querySelector('.premium-links'));
  const mobileNavigation = document.querySelector('.premium-mobile-menu nav');
  for (const [key, href, label] of [
    ['games', '/?view=codeLab#all-coding-games', 'All games'],
    ['studio', '/creative-studio.html', 'Creative Studio'],
    ['about', '/about.html', 'About'],
  ]) {
    if (!mobileNavigation || mobileNavigation.querySelector('[data-idilewa-route-link="' + key + '"]')) continue;
    const link = document.createElement('a');
    link.href = href;
    link.className = 'premium-auth-link';
    link.dataset.idilewaRouteLink = key;
    link.textContent = label;
    mobileNavigation.append(link);
  }
  addAccountLink(document.querySelector('.premium-links'));
  addAccountLink(mobileNavigation);
  addCreateAccountLink(document.querySelector('.premium-links'));
  addCreateAccountLink(mobileNavigation);
  if (!view) return;
  if (!${JSON.stringify([...validViews])}.includes(view)) return;
  if (typeof window.go !== 'function') throw new Error('Standalone app view navigation is unavailable.');
  window.go(view);
  history.replaceState(null, '', location.pathname + location.hash);
})();
</script>`;
  const navigationCtaPattern = /<sakuga-button\b(?=[^>]*class="sakuga-nav-cta")(?=[^>]*onclick="go\('academy'\)")[^>]*>([\s\S]*?)<\/sakuga-button>/;
  if (!navigationCtaPattern.test(html)) {
    throw new Error('Standalone app is missing the expected header call to action.');
  }
  const withNavigationCta = html.replace(
    navigationCtaPattern,
    '<a class="id-btn id-btn--primary id-nav__cta" href="/parents.html#/parent-signup">$1</a>',
  ).replace(
    '<sakuga-button type="button" class="sakuga-nav-cta" onclick="go(\'academy\')">Get Started</sakuga-button>',
    '<a class="id-btn id-btn--primary id-nav__cta" href="/parents.html#/parent-signup">Get Started</a>',
  );
  const transformed = replaceHomepagePrimaryNavigation(withNavigationCta)
    .replace(codeLabHeader, codeLabHeaderWithStudio)
    .replace(footerYearAssignment, '(()=>{const yearElement=document.getElementById("footerYear");if(yearElement)yearElement.textContent=new Date().getFullYear()})();')
    .replace('<h3>Source</h3>', '<h2>Source</h2>');
  const guarded = guardBilingualGame(transformed);
  const closingHeadIndex = guarded.toLowerCase().lastIndexOf('</head>');
  if (closingHeadIndex === -1) {
    throw new Error('Standalone app is missing its closing head tag.');
  }
  const styled = guarded.slice(0, closingHeadIndex)
    .concat(accessibilityStyles, codeLabNavigationStyles, guarded.slice(closingHeadIndex));
  const closingBodyIndex = styled.toLowerCase().lastIndexOf('</body>');
  if (closingBodyIndex === -1) {
    throw new Error('Standalone app is missing its closing body tag.');
  }

  return styled.slice(0, closingBodyIndex)
    .concat(
      viewBootstrap,
      legacyLearningBootstrap,
      siteFooterBootstrap,
      '<script type="module" src="/src/homepageArcadeIntegration.js"></script>',
      styled.slice(closingBodyIndex),
    );
}

function injectSupportAssistant(html) {
  let result = html;
  if (!/src="\/src\/supportAssistant\.js"/.test(result)) {
    const supportBodyIndex = result.toLowerCase().lastIndexOf('</body>');
    if (supportBodyIndex === -1) {
      throw new Error('Public page is missing its closing body tag.');
    }
    result = result.slice(0, supportBodyIndex)
      .concat(supportAssistantBootstrap, result.slice(supportBodyIndex));
  }
  if (!/src="\/src\/cookieBanner\.js"/.test(result)) {
    const cookieBodyIndex = result.toLowerCase().lastIndexOf('</body>');
    if (cookieBodyIndex === -1) {
      throw new Error('Public page is missing its closing body tag.');
    }
    result = result.slice(0, cookieBodyIndex)
      .concat(cookieBannerBootstrap, result.slice(cookieBodyIndex));
  }
  return result;
}

export function createStandaloneAppPlugin(rootDirectory) {
  const indexPath = resolve(rootDirectory, 'index.html');

  return {
    name: 'idilewa-standalone-app',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (!context?.filename) return html;
        if (resolve(context.filename) === indexPath) {
          return injectSupportAssistant(transformAppHtml(html));
        }
        const route = basename(context.filename).replace(/\.html$/i, '');
        if (standalonePages.has(route)) return html;
        if (route === 'development-center') return injectSupportAssistant(html);
        if (route === 'milestone-achievement') {
          return injectSupportAssistant(transformMilestoneAchievementHtml(html));
        }
        if (route === 'pricing') return injectSupportAssistant(html);
        if (route === 'kids-signup' || route === 'payment') return html;
        if (!nativeAppPages.has(route)) return renderRouteRedirect(route);
        const routeHtml = route === 'about'
          ? transformAboutHtml(html)
          : html;
        const nativeHtml = transformNativeAppHtml(routeHtml, route);
        const transformed = route === 'creative-studio'
          ? transformCreativeStudioHtml(nativeHtml)
          : nativeHtml;
        return injectSupportAssistant(transformed);
      },
    },
  };
}
