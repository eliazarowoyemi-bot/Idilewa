import { defineConfig } from 'vite';
import { basename, resolve } from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createStandaloneAppPlugin, standalonePages } from './src/standaloneAppRoutes.js';

const routes = [
  'auth-callback', 'index', 'parents', 'about', 'faq', 'family-tasks', 'connect_students', 'connect_teachers', 'consent', 'course',
  'ai-conversation',
  'keepers',
  'kids', 'languages', 'lesson', 'login', 'oral', 'heritage-library', 'oral_genre', 'oriki', 'owe',
  'owe_add', 'owe_detail', 'owe_story', 'owe_reflection', 'pricing', 'kids-signup', 'payment', 'profile',
  'trainer', 'tutor', 'educator-portal', 'voices', 'voice_lessons', 'creative-studio',
  'development-center', 'milestone-achievement', 'onboarding', 'mathematics-champions',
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

function vercelAnalyticsPlugin() {
  return {
    name: 'vercel-analytics',
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [{
          tag: 'script',
          attrs: { type: 'module', src: '/src/vercelAnalytics.js' },
          injectTo: 'head',
        }];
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

export default defineConfig({
  server: {
    allowedHosts: ['sb-3da5tp7nkvm7.vercel.run'],
  },
  plugins: [react(), tailwindcss(), createStandaloneAppPlugin(__dirname), vercelAnalyticsPlugin(), sakugaVfxPlugin()],
  envPrefix: [
    'VITE_PLOTWEAVER_API_BASE_URL',
    'VITE_CONVEX_URL',
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PROJECT_URL',
    'VITE_SUPABASE_ANON_KEY',
    'VITE_STRIPE_PUBLISHABLE_KEY',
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
