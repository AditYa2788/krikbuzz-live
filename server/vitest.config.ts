import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/*.test.ts'],
    // Unit tests never connect. This is just enough for config.ts to load.
    env: {
      DATABASE_URL: 'postgres://unused',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
    },
  },
});
