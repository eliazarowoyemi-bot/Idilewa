/**
 * Idilewa v5 Visual Asset Manifest
 *
 * Single source of truth for all 43 Pixar-style African heritage 3D WebP scenes
 * (86 files: full-resolution hero + lightweight -800 card variants) stored in
 * /public/assets/aistudio/ and served from /assets/aistudio/.
 */

const BASE = '/assets/aistudio/';

function entry(fullFile, smFile) {
  const full = `${BASE}${fullFile}`;
  const sm = `${BASE}${smFile}`;
  return Object.freeze({
    full,
    sm,
    srcset: `${sm} 800w, ${full} 1600w`,
  });
}

// Photo scenes ship at their native size, so the srcset carries the real widths
// and every use can reserve the right box before the file arrives.
function scene(fullFile, smFile, width, height, smWidth, smHeight) {
  const full = `${BASE}${fullFile}`;
  const sm = `${BASE}${smFile}`;
  return Object.freeze({
    full,
    sm,
    width,
    height,
    smWidth,
    smHeight,
    srcset: `${sm} ${smWidth}w, ${full} ${width}w`,
  });
}

export const V5_ASSETS = Object.freeze({
  // Approved photo scenes. Each one has exactly one home, chosen for the page or
  // moment it explains: see PAGE_HERO_SCENE in app.js, about.html, family-tasks.html,
  // mathematics-champions.html and the celebration card in milestone-achievement.html.
  sceneCraftBuild: scene(
    'v5-scene-craft-build_7902af9f.webp', 'v5-scene-craft-build-480_7902af9f.webp', 626, 619, 480, 475,
  ),
  sceneHeritageBeads: scene(
    'v5-scene-heritage-beads_7884b8f0.webp', 'v5-scene-heritage-beads-480_7884b8f0.webp', 626, 619, 480, 475,
  ),
  sceneCraftProud: scene(
    'v5-scene-craft-proud_04f9454c.webp', 'v5-scene-craft-proud-480_04f9454c.webp', 626, 619, 480, 475,
  ),
  scenePlayBeads: scene(
    'v5-scene-play-beads_c4e3a024.webp', 'v5-scene-play-beads-480_c4e3a024.webp', 626, 619, 480, 475,
  ),
  sceneRainMeasure: scene(
    'v5-scene-rain-measure_4eb70158.webp', 'v5-scene-rain-measure-480_4eb70158.webp', 627, 619, 480, 474,
  ),
  sceneGardenLab: scene(
    'v5-scene-garden-lab_ea6bdc69.webp', 'v5-scene-garden-lab-480_ea6bdc69.webp', 883, 439, 480, 239,
  ),
  sceneOralRecording: scene(
    'v5-scene-oral-recording_dda19a86.webp', 'v5-scene-oral-recording-480_dda19a86.webp', 627, 619, 480, 474,
  ),

  // Roles
  roleLearn: entry('v5-role-learn_dbe4ed4e.webp', 'v5-role-learn-800_cd745a13.webp'),
  roleTutor: entry('v5-role-tutor_f7aaa9f4.webp', 'v5-role-tutor-800_e8b802fd.webp'),
  roleExplore: entry('v5-role-explore_f970cf9f.webp', 'v5-role-explore-800_1768aafa.webp'),
  roleParent: entry('v5-role-parent_c1abcc2e.webp', 'v5-role-parent-800_bc870750.webp'),

  // Destinations
  destLanguage: entry('v5-dest-language_a3530157.webp', 'v5-dest-language-800_8eb31546.webp'),
  destCreate: entry('v5-dest-create_cc9343cf.webp', 'v5-dest-create-800_03bfdfe3.webp'),
  destGames: entry('v5-dest-games_04a8f79d.webp', 'v5-dest-games-800_02b444b7.webp'),
  destMaths: entry('v5-dest-maths_9d4ff62e.webp', 'v5-dest-maths-800_44dbbf17.webp'),
  destLife: entry('v5-dest-life_d90d276b.webp', 'v5-dest-life-800_30c69279.webp'),
  destTutor: entry('v5-dest-tutor_e078bff2.webp', 'v5-dest-tutor-800_c3a91f64.webp'),

  // Modules
  about: entry('v5-m-about_2ff618e3.webp', 'v5-m-about-800_d709fba7.webp'),
  academy: entry('v5-m-academy_040da2d6.webp', 'v5-m-academy-800_36aba4b8.webp'),
  arcade: entry('v5-m-arcade_699f0935.webp', 'v5-m-arcade-800_0e85c488.webp'),
  coding: entry('v5-m-coding_8ca10227.webp', 'v5-m-coding-800_dbf6bafc.webp'),
  conversation: entry('v5-m-conversation_8c923bc2.webp', 'v5-m-conversation-800_f3de3dd1.webp'),
  creative: entry('v5-m-creative_5e10a71d.webp', 'v5-m-creative-800_d796c447.webp'),
  design: entry('v5-m-design_34a93fc2.webp', 'v5-m-design-800_f1137b9e.webp'),
  discover: entry('v5-m-discover_f34d5e43.webp', 'v5-m-discover-800_0911f85c.webp'),
  family: entry('v5-m-family_c21992c8.webp', 'v5-m-family-800_e9df5c13.webp'),
  faq: entry('v5-m-faq_69318154.webp', 'v5-m-faq-800_4523187f.webp'),
  games: entry('v5-m-games_8c917f97.webp', 'v5-m-games-800_6da25d57.webp'),
  heritage: entry('v5-m-heritage_00b3c117.webp', 'v5-m-heritage-800_c52efde9.webp'),
  journey: entry('v5-m-journey_5862f440.webp', 'v5-m-journey-800_994f92af.webp'),
  learner: entry('v5-m-learner_0e169e81.webp', 'v5-m-learner-800_9e71cbc6.webp'),
  life: entry('v5-m-life_d0faec66.webp', 'v5-m-life-800_36c7e13b.webp'),
  ludo: entry('v5-m-ludo_5d15b8da.webp', 'v5-m-ludo-800_d1ab9ddd.webp'),
  marketMaths: entry('v5-m-market-maths_d86ccea8.webp', 'v5-m-market-maths-800_7c352c79.webp'),
  maths: entry('v5-m-maths_463b0c08.webp', 'v5-m-maths-800_3c795944.webp'),
  money: entry('v5-m-money_2f77e8ce.webp', 'v5-m-money-800_be4d2c5e.webp'),
  parent: entry('v5-m-parent_bffdd6f6.webp', 'v5-m-parent-800_02cb6c64.webp'),
  parentPlans: entry('v5-m-parent-plans_bec5d8b1.webp', 'v5-m-parent-plans-800_8d9cbb2d.webp'),
  presentation: entry('v5-m-presentation_29f038c4.webp', 'v5-m-presentation-800_14ea2b55.webp'),
  pricing: entry('v5-m-pricing_edcb14cf.webp', 'v5-m-pricing-800_5d985be2.webp'),
  signin: entry('v5-m-signin_7d0bcdec.webp', 'v5-m-signin-800_bba64f99.webp'),
  turbo: entry('v5-m-turbo_581827ff.webp', 'v5-m-turbo-800_22670964.webp'),
  tutor: entry('v5-m-tutor_374c12fb.webp', 'v5-m-tutor-800_063f6277.webp'),
  tutorAssessment: entry('v5-m-tutor-assessment_e23d77a6.webp', 'v5-m-tutor-assessment-800_54431f1f.webp'),
  tutorMarket: entry('v5-m-tutor-market_620e60bb.webp', 'v5-m-tutor-market-800_c58772b4.webp'),
  tutorSignup: entry('v5-m-tutor-signup_f6bd620d.webp', 'v5-m-tutor-signup-800_9eabccda.webp'),
  verification: entry('v5-m-verification_03254b20.webp', 'v5-m-verification-800_505686bb.webp'),
  verificationPortal: entry('v5-m-verification-portal_47d60e16.webp', 'v5-m-verification-portal-800_47d15298.webp'),
  vocabulary: entry('v5-m-vocabulary_6c629ad1.webp', 'v5-m-vocabulary-800_02233b01.webp'),
  world: entry('v5-m-world_9470a577.webp', 'v5-m-world-800_1d75e6a1.webp'),
});

export function v5Url(key, size = 'sm') {
  const asset = V5_ASSETS[key] || V5_ASSETS.journey;
  return size === 'full' ? asset.full : asset.sm;
}

export function v5Srcset(key) {
  const asset = V5_ASSETS[key] || V5_ASSETS.journey;
  return asset.srcset;
}

export const V5_ROLES = Object.freeze({
  child: V5_ASSETS.roleLearn,
  learn: V5_ASSETS.roleLearn,
  parent: V5_ASSETS.roleParent,
  tutor: V5_ASSETS.roleTutor,
  explore: V5_ASSETS.roleExplore,
});

export const V5_DESTINATIONS = Object.freeze({
  language: V5_ASSETS.destLanguage,
  create: V5_ASSETS.destCreate,
  games: V5_ASSETS.destGames,
  maths: V5_ASSETS.destMaths,
  life: V5_ASSETS.destLife,
  tutor: V5_ASSETS.destTutor,
});

export const V5_UNITS = Object.freeze({
  1: V5_ASSETS.vocabulary,
  2: V5_ASSETS.life,
  3: V5_ASSETS.conversation,
  4: V5_ASSETS.world,
});

export const V5_GAMES = Object.freeze({
  first: V5_ASSETS.coding,
  orbit: V5_ASSETS.arcade,
  seek: V5_ASSETS.world,
  fruit: V5_ASSETS.marketMaths,
  science: V5_ASSETS.discover,
  chefs: V5_ASSETS.life,
  adventure: V5_ASSETS.academy,
  mouse: V5_ASSETS.ludo,
  pet: V5_ASSETS.parent,
  zombie: V5_ASSETS.games,
  temple: V5_ASSETS.turbo,
});

export const V5_HERITAGE_DECK = Object.freeze({
  'Yorùbá': V5_ASSETS.heritage,
  'Igbo': V5_ASSETS.destLanguage,
  'Hausa': V5_ASSETS.about,
  'Swahili': V5_ASSETS.family,
});

export const V5_TUTORS = Object.freeze([
  V5_ASSETS.tutorSignup,
  V5_ASSETS.tutor,
  V5_ASSETS.verificationPortal,
  V5_ASSETS.roleTutor,
]);

export const V5_LEARNER_STORIES = Object.freeze([
  V5_ASSETS.roleLearn,
  V5_ASSETS.coding,
  V5_ASSETS.learner,
  V5_ASSETS.presentation,
]);

export const V5_LEGACY_MAP = Object.freeze({
  'landing-home-hero.webp': V5_ASSETS.journey.full,
  'landing-feature-voice.webp': V5_ASSETS.vocabulary.sm,
  'landing-feature-code.webp': V5_ASSETS.coding.sm,
  'landing-feature-ai.webp': V5_ASSETS.conversation.sm,
  'landing-feature-heritage.webp': V5_ASSETS.heritage.sm,
  'landing-journey-learners.webp': V5_ASSETS.academy.full,
  'how-it-works-journey-reference.jpg': V5_ASSETS.journey.full,
  'how-it-works-journey.jpg': V5_ASSETS.journey.full,
  'how-it-works-journey.png': V5_ASSETS.journey.full,
  'hero-home.jpg': V5_ASSETS.journey.full,
  'hero-home.png': V5_ASSETS.journey.full,
  'hero-reader.jpg': V5_ASSETS.family.sm,
  'listening-reader.jpg': V5_ASSETS.vocabulary.sm,
  'speaking-practice-child.jpg': V5_ASSETS.vocabulary.sm,
  'voice-practice-reference.jpeg': V5_ASSETS.vocabulary.sm,
  'stories-culture.jpg': V5_ASSETS.heritage.sm,
  'story-grandmother.jpg': V5_ASSETS.heritage.sm,
  'code-kids.jpg': V5_ASSETS.coding.sm,
  'african-kids-friends.jpg': V5_ASSETS.roleExplore.sm,
  'home-family-learning.jpg': V5_ASSETS.family.sm,
  'yoruba-educator-woman.jpg': V5_ASSETS.roleTutor.sm,
  'yoruba-educator-man.jpg': V5_ASSETS.tutorSignup.sm,
  'yoruba-kids-culture.jpg': V5_ASSETS.destLanguage.sm,
  'child-language-yoruba.jpg': V5_ASSETS.destLanguage.sm,
  'child-language-igbo.jpg': V5_ASSETS.vocabulary.sm,
  'child-language-hausa.jpg': V5_ASSETS.about.sm,
  'child-language-swahili.jpg': V5_ASSETS.family.sm,
  'contact-idilewa-team.png': V5_ASSETS.destTutor.sm,
  'idilewa-family-view.png': V5_ASSETS.family.full,
  'idilewa-mobile-app-template.jpg': V5_ASSETS.journey.sm,
  'idilewa-code-robot.jpg': V5_ASSETS.destCreate.sm,
  'payment-hero.png': V5_ASSETS.pricing.full,
  'page-about-1.jpg': V5_ASSETS.about.full,
  'page-profile-1.jpg': V5_ASSETS.learner.sm,
  'teacher-guides/yoruba-iya-aduke.png': V5_ASSETS.roleTutor.sm,
  'teacher-guides/igbo-ngozi-nwosu.png': V5_ASSETS.tutor.sm,
  'teacher-guides/hausa-aisha-muhammad.png': V5_ASSETS.verification.sm,
  'teacher-guides/swahili-amina-juma.png': V5_ASSETS.destTutor.sm,
});

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

export function v5Img(key, {
  alt = '',
  size = 'sm',
  motion = '',
  className = '',
  loading = 'lazy',
  fetchPriority = '',
  sizes = '(max-width: 768px) 100vw, 640px',
  decorative = false,
} = {}) {
  const asset = V5_ASSETS[key] || V5_ASSETS.journey;
  const src = size === 'full' ? asset.full : asset.sm;
  const motionAttr = motion ? ` data-v5-motion="${esc(motion)}"` : '';
  const priorityAttr = fetchPriority ? ` fetchpriority="${esc(fetchPriority)}"` : '';
  const ariaAttr = decorative ? ' aria-hidden="true"' : '';
  const cls = className ? ` class="${esc(className)}"` : '';
  return `<img${cls} src="${src}" srcset="${asset.srcset}" sizes="${esc(sizes)}" alt="${esc(decorative ? '' : alt)}" loading="${esc(loading)}" decoding="async"${motionAttr}${priorityAttr}${ariaAttr} draggable="false" />`;
}

export function resolveLegacyAsset(filename) {
  const raw = String(filename || '');
  if (raw.startsWith('/assets/aistudio/') || raw.startsWith('assets/aistudio/')) {
    return raw.startsWith('/') ? raw : `/${raw}`;
  }
  const clean = raw.replace(/^(\.\/|\/)?assets\//, '');
  if (V5_LEGACY_MAP[clean]) return V5_LEGACY_MAP[clean];
  if (clean.startsWith('heritage-library/age-')) return V5_ASSETS.academy.sm;
  if (clean.startsWith('heritage-library/collection-folktales')) return V5_ASSETS.heritage.sm;
  if (clean.startsWith('heritage-library/collection-history')) return V5_ASSETS.about.sm;
  if (clean.startsWith('heritage-library/collection-lullabies')) return V5_ASSETS.family.sm;
  if (clean.startsWith('heritage-library/collection-proverbs')) return V5_ASSETS.conversation.sm;
  if (clean.startsWith('heritage-library/collection-riddles')) return V5_ASSETS.discover.sm;
  if (clean.startsWith('heritage-library/collection-poetry')) return V5_ASSETS.presentation.sm;
  if (clean.startsWith('heritage-library/entry-yo-')) return V5_ASSETS.heritage.sm;
  if (clean.startsWith('heritage-library/entry-ig-')) return V5_ASSETS.destLanguage.sm;
  if (clean.startsWith('heritage-library/entry-ha-')) return V5_ASSETS.about.sm;
  if (clean.startsWith('heritage-library/entry-sw-')) return V5_ASSETS.family.sm;
  if (clean.startsWith('heritage-library/')) return V5_ASSETS.heritage.sm;
  if (clean.startsWith('onboarding-reference/role-parent')) return V5_ASSETS.roleParent.sm;
  if (clean.startsWith('onboarding-reference/role-tutor')) return V5_ASSETS.roleTutor.sm;
  if (clean.startsWith('onboarding-reference/role-child')) return V5_ASSETS.roleLearn.sm;
  if (clean.startsWith('onboarding-reference/child-avatar')) return V5_ASSETS.roleLearn.sm;
  if (clean.startsWith('onboarding-reference/avatar-child')) return V5_ASSETS.roleLearn.sm;
  if (clean.startsWith('onboarding-reference/profile-avatar')) return V5_ASSETS.learner.sm;
  if (clean.startsWith('onboarding-reference/learn-teacher')) return V5_ASSETS.tutor.sm;
  if (clean.startsWith('onboarding-reference/home-culture')) return V5_ASSETS.about.sm;
  if (clean.startsWith('onboarding-reference/home-proverbs')) return V5_ASSETS.heritage.sm;
  if (clean.startsWith('onboarding-reference/home-ifa')) return V5_ASSETS.world.sm;
  if (clean.startsWith('onboarding-reference/home-lesson')) return V5_ASSETS.vocabulary.sm;
  if (clean.startsWith('onboarding-reference/culture-oriki')) return V5_ASSETS.presentation.sm;
  if (clean.startsWith('onboarding-reference/culture-proverbs')) return V5_ASSETS.heritage.sm;
  if (clean.startsWith('onboarding-reference/culture-traditions')) return V5_ASSETS.family.sm;
  if (clean.startsWith('onboarding-reference/culture-ifa')) return V5_ASSETS.world.sm;
  if (clean.startsWith('onboarding-reference/culture-voices')) return V5_ASSETS.conversation.sm;
  if (clean.startsWith('onboarding-reference/splash-')) return V5_ASSETS.journey.full;
  if (clean.startsWith('onboarding-reference/welcome-')) return V5_ASSETS.roleExplore.full;
  return V5_ASSETS.journey.sm;
}
