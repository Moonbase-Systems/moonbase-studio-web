import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['layers/**/*.spec.ts', 'config/**/*.spec.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
});
