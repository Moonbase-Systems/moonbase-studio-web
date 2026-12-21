import { globalIgnores } from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import prettierPlugin from 'eslint-plugin-prettier';
import securityPlugin from 'eslint-plugin-security';
import simpleImportSort from 'eslint-plugin-simple-import-sort';

import withNuxt from './.nuxt/eslint.config.mjs';

export default withNuxt([
  prettierConfig,
  {
    plugins: {
      prettierPlugin,
      securityPlugin,
      'simple-import-sort': simpleImportSort,
    },
    languageOptions: {
      ecmaVersion: 'latest',
    },
    rules: {
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'vue/no-empty-component-block': 1,
      'vue/block-order': [
        'error',
        {
          order: ['script', 'template', 'style'],
        },
      ],
    },
  },
  {
    // The landing is a second Nuxt root; @nuxt/eslint only knows Studio's pages and layouts.
    files: ['landing/app/app.vue', 'landing/app/pages/**/*.vue', 'landing/app/layouts/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  globalIgnores([
    'coverage/**',
    'layers/studio/app/models/bridge/contract.generated.ts',
    'layers/studio/app/models/bridge/examples.generated.ts',
    'layers/studio/app/models/bridge/schema/**',
  ]),
]);
