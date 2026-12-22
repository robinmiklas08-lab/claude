import { defineConfig, devices } from '@playwright/test';
import { APP_URL, STUB_URL } from './tests/e2e-supabase/config.mjs';

// Supabase stub suite: the app (built into .next-stub, Supabase mode) talks to a loopback stub, never to a real project.
// Build first with `npm run build:stub`; run with `npm run test:e2e:stub`.
// One worker, no parallelism: the stub holds shared state (modes, request log) and the ports are fixed.
const chromiumPath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: './tests/e2e-supabase',
  testMatch: '**/*.spec.ts',
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: APP_URL,
    trace: 'off',
    launchOptions: chromiumPath ? { executablePath: chromiumPath, args: ['--no-sandbox'] } : {},
  },
  // The stub (stub-main.mjs) starts before the tests and is stopped (SIGTERM) after them. The app is started by the fixtures.
  webServer: {
    command: 'node tests/e2e-supabase/stub-main.mjs',
    url: `${STUB_URL}/__health`,
    reuseExistingServer: false,
    timeout: 20_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    env: { NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
  },
  projects: [
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
