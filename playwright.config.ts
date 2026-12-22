import { defineConfig, devices } from '@playwright/test';

// Base URL and browser are configurable so the suite runs locally, in CI, or against a deployed build.
// RESTO_E2E_BASE_URL: default http://localhost:3100 (a production server is started automatically if none is running).
// CHROMIUM_PATH: optional path to an existing Chromium binary; defaults to Playwright's bundled browser.
const PORT = 3100;
const baseURL = process.env.RESTO_E2E_BASE_URL ?? `http://localhost:${PORT}`;
const chromiumPath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'off',
    launchOptions: chromiumPath ? { executablePath: chromiumPath, args: ['--no-sandbox'] } : {},
  },
  webServer: process.env.RESTO_E2E_BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        // Demo suite: whatever the shell has, this server runs on demo data. Supabase mode is tested by its own suite.
        env: { RESTO_DATA_SOURCE: 'demo' },
      },
  projects: [
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
