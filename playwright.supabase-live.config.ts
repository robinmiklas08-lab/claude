import { defineConfig, devices } from '@playwright/test';
import { LIVE_APP_URL, assertLiveAllowed, effectiveEnv } from './tests/e2e-live/live-guard.mjs';

// LIVE suite: read-only checks against the RESTO Development project. Opt-in, never part of another suite.
// This line runs when the config is loaded, so a refusal stops Playwright before any build, server, browser or request.
assertLiveAllowed(effectiveEnv());

const chromiumPath = process.env.CHROMIUM_PATH;

// The browser may only reach the app on 127.0.0.1. This holds for everything it starts, workers included, and for plain
// IP addresses. A proxy would resolve names itself, so it is off. WebRTC ignores host rules for UDP: it has its own switch.
const LOOPBACK_ONLY = [
  '--no-proxy-server',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
];

export default defineConfig({
  testDir: './tests/e2e-live',
  testMatch: '**/*.spec.ts',
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: LIVE_APP_URL,
    // Service workers could send requests that page routing does not see.
    serviceWorkers: 'block',
    trace: 'off',
    launchOptions: chromiumPath ? { executablePath: chromiumPath, args: ['--no-sandbox', ...LOOPBACK_ONLY] } : { args: LOOPBACK_ONLY },
  },
  // Checks the environment again, verifies the project's fingerprint, then builds and starts the app with a locked network.
  webServer: {
    command: 'node tests/e2e-live/live-guard.mjs serve',
    url: `${LIVE_APP_URL}/icon.svg`,
    reuseExistingServer: false,
    timeout: 300_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
  projects: [
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
