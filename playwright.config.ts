import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: 0,
  // 07c: one at a time. Two workers on a CPU-only (SwiftShader) machine made the per-frame
  // timings and the timing-dependent scenarios flaky.
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    trace: 'off',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    // MP1: the multiplayer rooms (Cloudflare Worker + Durable Objects, run locally by wrangler).
    // The preview server passes /api through to it (vite.config.ts).
    {
      command: 'npm run rooms',
      url: 'http://127.0.0.1:8787/api/rooms/health',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
