import { defineConfig } from '@playwright/test';

/** These run in every browser. The others need tricks that only Chromium knows. */
const EVERYWHERE = /browsers\.spec\.ts/;

export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  workers: 1,
  // A test.only that was left behind must not let the checks pass after one test.
  forbidOnly: !!process.env.CI,
  use: {
    // Repeating a failure is expensive, because the game is drawn in software.
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        // The container has no GPU, so WebGL runs in software.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
    {
      name: 'firefox',
      testMatch: EVERYWHERE,
      use: { browserName: 'firefox', launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } } },
    },
    { name: 'webkit', testMatch: EVERYWHERE, use: { browserName: 'webkit' } },
  ],
});
