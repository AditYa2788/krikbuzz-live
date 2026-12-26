import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Enough for config.ts to load. CI sets real addresses for the contract tests.
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://unused',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
    },
  },
});
