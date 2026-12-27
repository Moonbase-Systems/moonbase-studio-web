import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['layers/**/*.spec.ts', 'config/**/*.spec.ts'],
    environment: 'node',
    passWithNoTests: true,
    // The package holds TypeScript sources, which Node cannot run by itself.
    server: { deps: { inline: ['@moonbase/commander-protocol'] } },
  },
});
