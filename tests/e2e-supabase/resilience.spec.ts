import { expect, expectCleanLogs, test } from './fixtures';
import { restaurantNames, waitForApp, PARNU_RESTAURANTS } from './helpers';

// Cache, retry and error behaviour of the public data layer (lib/supabase/public.ts) as the visitor experiences it.
// Every test that needs a cold cache or exact hit counts restarts the app first (the data cache lives on disk and
// survives only within one app process here), then resets the stub, then sets the failure mode.

const TABLES = ['cities', 'restaurants', 'dishes'] as const;
const DEMO_NAMES = /Tide & Timber|Birch & Barley|Salt & Ember|Quiet Harbour|Old Town Pasta|Harju Kitchen/;
const STUB_HOST = /127\.0\.0\.1:3291|STUB|stub status/;
/** The page's own error panel (Next also renders an empty role=alert route announcer). */
const alertOf = (page: import('@playwright/test').Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

async function coldStart(appServer: { restart(): Promise<void> }, stub: { reset(): Promise<unknown> }) {
  await appServer.restart();
  await stub.reset();
}

/**
 * Backend attempts for `cities` during ONE visitor request while it fails in `mode`. A failing root layout is rendered
 * more than once per request by Next (the page render plus the error-recovery renders), and each render asks the data
 * layer again because failed reads are never cached. So absolute counts depend on Next; the retry rule is the RATIO
 * between a retried failure (503, dropped connection) and a non-retried one (500).
 */
async function citiesAttempts(
  page: import('@playwright/test').Page,
  stub: import('./fixtures').StubClient,
  appServer: { restart(): Promise<void> },
  mode: 'status' | 'drop',
  status?: number,
) {
  await coldStart(appServer, stub);
  await stub.mode('cities', mode, { status });
  const response = await page.goto('/');
  expect(response?.status()).toBe(500);
  return (await stub.log()).hits.cities ?? 0;
}

test.describe('caching', () => {
  test('five page loads cost one backend read per table', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    for (let i = 0; i < 5; i++) {
      await page.goto('/');
      await waitForApp(page);
    }
    const log = await stub.log();
    expect(log.hits).toEqual({ cities: 1, restaurants: 1, dishes: 1 });
    await stub.expectNoFlags();
  });

  test('Discover and Search share the cached data (no extra reads for another page or another query)', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await page.goto('/');
    await waitForApp(page);
    const warm = (await stub.log()).hits;
    for (const url of ['/search', '/search?type=dishes', '/search?q=tide']) {
      await page.goto(url);
      await waitForApp(page);
    }
    expect((await stub.log()).hits).toEqual(warm);
  });

  test('data changed in the backend does not show inside the 60 s window', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await page.goto('/');
    await waitForApp(page);
    await stub.rated(true);
    await page.reload();
    await waitForApp(page);
    await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' })).toContainText('No ratings yet');
    expect((await stub.log()).hits.restaurants).toBe(1);
  });

  // ~65 s. Desktop only: the cache lives in the server, so repeating it on the mobile project adds nothing.
  test('@slow after 60 s the cache refreshes, and a failing backend keeps serving the last good data', async ({ page, stub, appServer }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'cache is server-side: desktop only');
    test.setTimeout(180_000);
    await coldStart(appServer, stub);

    // t = 0: first load fills the cache.
    await page.goto('/');
    await waitForApp(page);
    const t0 = Date.now();
    await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' })).toContainText('No ratings yet');
    expect((await stub.log()).hits).toEqual({ cities: 1, restaurants: 1, dishes: 1 });

    // Backend changes, then fails. Inside the window nothing reaches it.
    await stub.rated(true);
    await stub.mode('*', 'status', { status: 500 });
    await page.reload();
    await waitForApp(page);
    expect((await stub.log()).hits).toEqual({ cities: 1, restaurants: 1, dishes: 1 });

    // Wait for the window to close.
    await page.waitForTimeout(Math.max(0, 62_000 - (Date.now() - t0)));

    // Expired + backend failing: the visitor still gets the last good page (stale-on-error), not an error.
    const stale = await page.goto('/');
    expect(stale?.status()).toBe(200);
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' })).toContainText('No ratings yet'); // old data, not the new rating
    await expect.poll(async () => (await stub.log()).hits.restaurants, { message: 'a refresh was attempted' }).toBeGreaterThan(1);

    // Still failing: still the last good data, still no error page.
    const again = await page.goto('/');
    expect(again?.status()).toBe(200);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);

    // Backend recovers: the next visits pick up the fresh data.
    await stub.mode('*', 'ok');
    await expect(async () => {
      await page.goto('/');
      await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' })).toContainText('4.6', { timeout: 2000 });
    }).toPass({ timeout: 20_000, intervals: [1000] });
    await stub.expectNoFlags();
  });
});

test.describe('retry', () => {
  test('one transient 503 per table is retried once and the visitor sees a normal page', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('*', 'flaky');
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    expect((await stub.log()).hits).toEqual({ cities: 2, restaurants: 2, dishes: 2 });
  });

  test('a persistent 503 is retried once per read, then the branded error page appears quickly (HTTP 500, no demo data)', async ({ page, stub, appServer }) => {
    const single = await citiesAttempts(page, stub, appServer, 'status', 500); // one attempt per read: the baseline
    expect(single).toBeGreaterThanOrEqual(1);
    await coldStart(appServer, stub);
    await stub.mode('cities', 'status', { status: 503 });
    const started = Date.now();
    const response = await page.goto('/');
    const elapsed = Date.now() - started;
    expect(response?.status()).toBe(500);
    expect(elapsed).toBeLessThan(3000); // 250 ms retry delay, not the library's 1 s + 2 s + 4 s backoff
    expect((await stub.log()).hits.cities).toBe(single * 2); // every read is attempted exactly twice
    await expect(page.getByText('RESTO is unavailable right now')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(DEMO_NAMES);
    expect(text).not.toMatch(STUB_HOST);
  });

  test('a 500 is not retried (one attempt per read) and its error page is the same branded 500', async ({ page, stub, appServer }) => {
    const attempts = await citiesAttempts(page, stub, appServer, 'status', 500);
    expect(attempts).toBeGreaterThanOrEqual(1);
    expect(attempts).toBeLessThanOrEqual(3); // at most the page render and its error-recovery renders
    await expect(page.getByText('RESTO is unavailable right now')).toBeVisible();
  });

  test('a dropped connection is a network error: retried once per read, then the error page', async ({ page, stub, appServer }) => {
    const single = await citiesAttempts(page, stub, appServer, 'status', 500);
    const dropped = await citiesAttempts(page, stub, appServer, 'drop');
    expect(dropped).toBe(single * 2);
  });

  test('a response slower than 6 s is aborted and not retried', async ({ page, stub, appServer }) => {
    test.setTimeout(60_000);
    await coldStart(appServer, stub);
    await stub.mode('cities', 'slow', { ms: 9000 });
    const started = Date.now();
    const response = await page.goto('/');
    const elapsed = Date.now() - started;
    expect(response?.status()).toBe(500);
    expect(elapsed).toBeGreaterThan(5500);
    expect(elapsed).toBeLessThan(8500); // aborted at ~6 s, not waited out (9 s) and not retried (would be ~12 s)
    expect((await stub.log()).hits.cities).toBe(1);
  });
});

test.describe('error states', () => {
  test('cities down: the branded full-page error, HTTP 500, no demo names, nothing from the backend leaks', async ({ page, request, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('cities', 'status', { status: 500 });
    const response = await page.goto('/');
    expect(response?.status()).toBe(500);
    await expect(page.getByText('RESTO', { exact: true }).first()).toBeVisible();
    await expect(alertOf(page)).toContainText('RESTO is unavailable right now');
    const html = await (await request.get('/')).text();
    expect(html).not.toMatch(DEMO_NAMES);
    expect(html).not.toMatch(STUB_HOST);
    expect(html).not.toMatch(/Demo data: fictional restaurants/);
    expect((await page.locator('body').innerText())).not.toMatch(/Tallinn|Pärnu/);
  });

  test('restaurants down: the error appears inside the normal page shell, not a blank page, with working navigation', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('restaurants', 'status', { status: 500 });
    await page.goto('/');
    await expect(alertOf(page)).toContainText('We couldn’t load this page');
    await expect(page.locator('nav[aria-label="Main"]:visible')).toHaveCount(1); // the shell is still there
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(DEMO_NAMES);
    expect(text).not.toMatch(STUB_HOST);
    expect(text).not.toMatch(/Demo data: fictional restaurants/);
  });

  test('restaurants down, then back: "Try again" recovers without a manual reload', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('restaurants', 'status', { status: 500 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await stub.mode('restaurants', 'ok');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await expect(alertOf(page)).toHaveCount(0);
  });

  test('dishes down: the same in-shell error on Search', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('dishes', 'status', { status: 500 });
    await page.goto('/search');
    await expect(alertOf(page)).toContainText('We couldn’t load this page');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('empty tables are an empty state, not an error', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('restaurants', 'empty');
    await stub.mode('dishes', 'empty');
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.getByText('No restaurants yet')).toBeVisible();
    await expect(alertOf(page)).toHaveCount(0);
  });

  test('the error pages log only a digest: no URL, key or backend message reaches the server log or the console', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('cities', 'status', { status: 500 });
    const consoleText: string[] = [];
    page.on('console', (m) => consoleText.push(m.text()));
    await page.goto('/');
    await expect(alertOf(page)).toBeVisible();
    expectCleanLogs(appServer.logs());
    expect(consoleText.join('\n')).not.toMatch(/STUB|127\.0\.0\.1:3291|stub-anon/);
  });

  test('the browser never contacts the backend, even while it is failing', async ({ page, stub, appServer }) => {
    await coldStart(appServer, stub);
    await stub.mode('restaurants', 'status', { status: 503 });
    const backend: string[] = [];
    page.on('request', (req) => { if (req.url().includes(':3291') || req.url().includes('/rest/v1/')) backend.push(req.url()); });
    await page.goto('/');
    await expect(alertOf(page)).toBeVisible();
    expect(backend).toEqual([]);
  });
});
