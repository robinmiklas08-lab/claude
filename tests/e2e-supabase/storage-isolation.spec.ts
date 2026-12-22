import { expect, test } from './fixtures';
import { restaurantNames, waitForApp } from './helpers';

// Browser storage in Supabase mode is completely separate from Demo mode. The reverse direction (Demo mode ignoring
// the Supabase key) is covered by the Demo suite: tests/e2e/storage-isolation.spec.ts.
const DEMO_KEY = 'resto:state:v1';
const SUPABASE_KEY = 'resto:state:supabase:v1';
const TIDE_ID = '3c17a000-0000-4000-8000-000000000101';

const readKeys = (page: import('@playwright/test').Page) =>
  page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, JSON.parse(localStorage.getItem(k) ?? 'null')])));

test.describe('storage isolation (Supabase mode)', () => {
  test('a Demo-mode blob is ignored and never modified', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const demoBlob = { citySlug: 'tallinn', savedRestaurants: [TIDE_ID], savedDishes: ['d-x'], points: 999, followingRestaurants: ['r-x'] };
    await page.evaluate(([key, blob]) => localStorage.setItem(key as string, JSON.stringify(blob)), [DEMO_KEY, demoBlob]);
    await page.reload();
    await waitForApp(page);

    // Nothing from the demo blob leaks in: not its city, not its saves.
    await expect(page.getByRole('region', { name: 'Your location' })).toContainText('Pärnu (demo)');
    await expect(page.getByRole('button', { name: 'Save Tide & Timber' })).toBeVisible();
    await expect(restaurantNames(page)).toHaveCount(4);

    // Saving writes only the Supabase key.
    await page.getByRole('button', { name: 'Save Tide & Timber' }).click();
    await expect(page.getByRole('button', { name: 'Remove Tide & Timber from saved' })).toBeVisible();
    const keys = await readKeys(page);
    expect(Object.keys(keys).sort()).toEqual([SUPABASE_KEY, DEMO_KEY].sort());
    expect(keys[DEMO_KEY]).toEqual(demoBlob);
    expect((keys[SUPABASE_KEY] as { savedRestaurants: string[] }).savedRestaurants).toEqual([TIDE_ID]);
  });

  test('Supabase mode starts empty: no demo saves, follows, points or reviews', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Save Tide & Timber' }).click();
    await expect(page.getByRole('button', { name: 'Remove Tide & Timber from saved' })).toBeVisible();
    const state = (await readKeys(page))[SUPABASE_KEY] as Record<string, unknown>;
    expect(state.savedRestaurants).toEqual([TIDE_ID]);
    for (const key of ['followingRestaurants', 'followingUsers', 'savedDishes', 'likedPosts', 'bookmarkedPosts', 'transactions', 'loyalty', 'userReviews']) {
      expect(state[key], key).toEqual([]);
    }
    expect(state.points).toBe(0);
    expect(JSON.stringify(state)).not.toMatch(/tallinn"|d-hh-|r-hall/); // no demo ids
  });

  test('saved state persists in the Supabase key across reloads, and only there', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Save Tide & Timber' }).click();
    await page.reload();
    await waitForApp(page);
    await expect(page.getByRole('button', { name: 'Remove Tide & Timber from saved' })).toBeVisible();
    expect(Object.keys(await readKeys(page))).toEqual([SUPABASE_KEY]);
  });

  test('a corrupt Supabase blob falls back to the empty state instead of breaking the page', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.evaluate((key) => localStorage.setItem(key, '{not json'), SUPABASE_KEY);
    await page.reload();
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Save Tide & Timber' })).toBeVisible();
  });

  test('the browser never talks to the data backend itself', async ({ page }) => {
    const backendCalls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes(':3291') || req.url().includes('/rest/v1/')) backendCalls.push(req.url());
    });
    await page.goto('/');
    await waitForApp(page);
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    expect(backendCalls).toEqual([]);
  });

  test('no console errors or uncaught exceptions on Discover and Search', async ({ page, stub }) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    for (const url of ['/', '/search', '/search?type=dishes&q=pike']) {
      await page.goto(url);
      await waitForApp(page);
    }
    expect(problems).toEqual([]);
    await stub.expectNoFlags();
  });
});
