import { defineConfig } from '@playwright/test';

// Unit tests: pure functions and static source checks. No browser, no web server, no network.
export default defineConfig({
  testDir: './tests/unit',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
});
