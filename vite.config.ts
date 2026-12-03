import { defineConfig } from 'vitest/config';

// MP1: the multiplayer rooms run in a Worker (server/). In development and the e2e it is
// `npm run rooms` (wrangler dev on 8787); the dev and preview servers pass /api through to it, so
// the game finds the rooms on its own origin as it does when deployed.
const rooms = { '/api': { target: 'http://127.0.0.1:8787', ws: true, changeOrigin: true } };

export default defineConfig({
  // Relative base so the build can be hosted from any sub-path (GitHub Pages).
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { proxy: rooms },
  preview: { proxy: rooms },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Heavy headless runs (a 300 s raid, all 4,108 area files) take 1-4 s alone and went past the 5 s
    // default under the parallel suite now and then. Speed budgets are asserted inside the tests.
    testTimeout: 30_000,
  },
});
