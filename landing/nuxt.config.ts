import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineNuxtConfig } from 'nuxt/config';

import { CORE_LAYER_PATH, getFilesForLocale, IS_DEV, LANDING_SITE_URL, landingSecurityHeaders } from '../config';

const landingDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(landingDir, '..');
const localesDir = resolve(landingDir, 'i18n/locales');
// .env holds the local core path relative to the repository root; c12 resolves it from this directory.
const coreLayer = CORE_LAYER_PATH.startsWith('github:') ? CORE_LAYER_PATH : resolve(repoRoot, CORE_LAYER_PATH);

/** The public site: a second Nuxt root, generated to static files. It never extends layers/* (see ADR-014). */
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  extends: [[coreLayer, { auth: process.env.NUXT_LAYER_GITHUB_TOKEN, install: true }]],
  modules: ['@nuxtjs/i18n', 'nuxt-security'],
  css: ['~/assets/css/landing.css'],
  components: [{ path: resolve(landingDir, 'app/components'), pathPrefix: false, extensions: ['.vue'] }],
  app: {
    head: {
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon-96x96.png', sizes: '96x96' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'shortcut icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      ],
    },
  },
  hooks: {
    // GSAP and Three.js load on demand; a prefetch would send them to visitors who never use them.
    'build:manifest': (manifest) => {
      for (const item of Object.values(manifest)) item.prefetch = false;
    },
  },
  nitro: {
    preset: 'static',
    compressPublicAssets: { brotli: true },
    prerender: { routes: ['/', '/en'], crawlLinks: true, failOnError: true },
  },
  security: {
    enabled: !IS_DEV,
    headers: landingSecurityHeaders(),
    ssg: { meta: true, hashScripts: true, nitroHeaders: true, exportToPresets: false },
    rateLimiter: false,
    requestSizeLimiter: false,
    xssValidator: false,
    corsHandler: false,
    allowedMethodsRestricter: false,
  },
  i18n: {
    baseUrl: LANDING_SITE_URL,
    strategy: 'prefix_except_default',
    langDir: 'locales',
    defaultLocale: 'pl',
    detectBrowserLanguage: false,
    experimental: { typedOptionsAndMessages: 'default' },
    locales: [
      { code: 'pl', language: 'pl-PL', name: 'Polski', files: getFilesForLocale('pl', localesDir) },
      { code: 'en', language: 'en-US', name: 'English', files: getFilesForLocale('en', localesDir) },
    ],
  },
});
