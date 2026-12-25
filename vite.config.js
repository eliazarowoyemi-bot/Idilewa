import { defineConfig } from 'vite';
import { basename, resolve } from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createStandaloneAppPlugin, standalonePages } from './src/standaloneAppRoutes.js';

const routes = [
  'auth-callback', 'index', 'parents', 'about', 'faq', 'family-tasks', 'connect_students', 'connect_teachers', 'course', 'privacy', 'terms', 'support', 'delete-account', 'cookie-policy', 'refund-policy', 'child-safety',
  'ai-conversation',
  'keepers',
  'kids', 'languages', 'lesson', 'lesson-room', 'lesson-recordings', 'login', 'heritage-library', 'oral_genre', 'oriki', 'owe',
  'owe_add', 'owe_detail', 'owe_story', 'owe_reflection', 'pricing', 'kids-signup', 'payment', 'profile',
  'trainer', 'educator-portal', 'tutor-workspace', 'tutor-login', 'tutor-signup', 'tutor-verification', 'tutors', 'learner-portal', 'learner-login', 'guardian-connection', 'voices', 'voice_lessons', 'creative-studio',
  'development-center', 'milestone-achievement', 'onboarding', 'mathematics-champions', 'journey', 'welcome',
];

const input = Object.fromEntries(routes.map((route) => [route, resolve(__dirname, `${route}.html`)]));
const appSharedModules = new Set([
  'aiChatClient.js',
  'aiConversationLanguages.js',
  'communityProverbs.js',
  'heritageLibrary.js',
  'heritageLibraryData.js',
  'plotweaverClient.js',
  'siteFooterMarkup.js',
  'threeScene.js',
  'translationEngine.js',
  'voiceGradeCurriculum.js',
  'vowelsConsonantsData.js',
  'yorubaCodeEngine.js',
]);

function googleFontsPlugin() {
  const tags = [
    '<link rel="preconnect" href="https://fonts.googleapis.com" />',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Nunito:wght@400;500;700;800&display=swap" />',
  ].join('');
  return {
    name: 'idilewa-google-fonts',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (html.includes('fonts.googleapis.com/css2?family=Fredoka')) return html;
        return html.replace(/<\/head>/i, `${tags}</head>`);
      },
    },
  };
}

function sakugaVfxPlugin() {
  const scripts = ['button.js', 'toggle.js', 'slider.js'];
  return {
    name: 'idilewa-sakuga-vfx',
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const route = context?.filename ? basename(context.filename).replace(/\.html$/i, '') : '';
        if (standalonePages.has(route)) return [];
        return [
          { tag: 'link', attrs: { rel: 'stylesheet', href: '/sakuga-vfx/brand-theme.css' }, injectTo: 'head' },
          ...scripts.map((script) => ({
            tag: 'script',
            attrs: { src: `/sakuga-vfx/${script}`, defer: true },
            injectTo: 'head',
          })),
        ];
      },
    },
  };
}

function tutorLiveDataPlugin() {
  return {
    name: 'idilewa-tutor-live-data',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const route = context?.filename ? basename(context.filename).replace(/\.html$/i, '') : '';
        if (route !== 'educator-portal') return html;
        return [{
          tag: 'script',
          attrs: { type: 'module', src: '/src/tutorLiveData.js' },
          injectTo: 'body',
        }];
      },
    },
  };
}

export default defineConfig({
  server: {
    allowedHosts: (process.env.VITE_PREVIEW_ALLOWED_HOSTS || '')
      .split(',')
      .map((host) => host.trim())
      .filter(Boolean),
  },
  plugins: [googleFontsPlugin(), react(), tailwindcss(), createStandaloneAppPlugin(__dirname), sakugaVfxPlugin(), tutorLiveDataPlugin()],
  envPrefix: [
    'VITE_PLOTWEAVER_API_BASE_URL',
    'VITE_CONVEX_URL',
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PROJECT_URL',
    'VITE_SUPABASE_ANON_KEY',
    'VITE_TURN_URL',
    'VITE_TURN_USERNAME',
    'VITE_TURN_CREDENTIAL',
    'VITE_STRIPE_PUBLISHABLE',
    'STRIPE_PUBLISHABLE_KEY',
    'SUPABASE_URL',
    'SUPABASE_PUBLIC_URL',
    'SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ],
  build: {
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      input,
      output: {
        manualChunks(id) {
          const normalizedId = id.replaceAll('\\', '/');
          if (normalizedId.includes('/node_modules/')) {
            if (normalizedId.includes('/node_modules/three/')) return 'three-vendor';
            if (normalizedId.includes('/node_modules/@supabase/')) return 'supabase-vendor';
            return 'vendor';
          }
          if (normalizedId.includes('/src/') && appSharedModules.has(normalizedId.split('/').pop())) {
            return 'app-shared';
          }
          return undefined;
        },
      },
    },
  },
});
