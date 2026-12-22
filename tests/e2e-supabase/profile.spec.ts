import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { expectNoHorizontalOverflow, shot, TALLINN, waitForApp } from './helpers';

// Supabase mode has no accounts yet, so /profile shows a guest whose activity lives in this browser only.
// The page used to answer HTTP 500 here, because it assumed that the demo user always exists.
const DEMO_KEY = 'resto:state:v1';
const SUPABASE_KEY = 'resto:state:supabase:v1';
const TIDE_ID = '3c17a000-0000-4000-8000-000000000101';
const PERCH_ID = '3c17a000-0000-4000-8000-000000000201';
const LOCAL_ONLY = 'Your activity is stored in this browser only';
/** Tab key in the URL, label, and what an empty guest profile shows there. */
const TABS = [
  ['reviews', 'Reviews', 'No reviews yet'],
  ['photos', 'Photos', 'No photos yet'],
  ['following', 'Following', 'You’re not following any restaurants yet.'],
  ['saved', 'Saved', 'Nothing saved'],
  ['settings', 'Settings', 'Preferences'],
] as const;

const tab = (page: Page, label: string) => page.getByRole('tab', { name: new RegExp(`^${label}`) });
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

/** Opens /profile with this browser storage already in place. */
async function openWith(page: Page, url: string, storage: Record<string, object>) {
  await page.goto('/icon.svg'); // same origin, no app code: nothing is written before the test's own data
  await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, storage);
  await page.goto(url);
  await waitForApp(page);
}

async function expectGuest(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Guest');
  await expect(page.getByRole('main')).toContainText(LOCAL_ONLY);
  // Nothing of the demo user or the demo wording.
  await expect(page.getByRole('main')).not.toContainText(/@|Demo mode|Reset demo data|Supabase|undefined|NaN/);
}

test.describe('guest profile', () => {
  test('answers 200 with a guest header and zero followers and photos', async ({ page, stub }, testInfo) => {
    const response = await page.goto('/profile');
    expect(response?.status()).toBe(200);
    await waitForApp(page);
    await expectGuest(page);
    await expect(page.getByLabel('Profile statistics').locator('> div')).toHaveText(['0Reviews', '0Photos', '0Followers', '0Following']);
    await expect(page.getByRole('button', { name: 'Edit profile' })).toBeDisabled();
    await stub.expectNoFlags();
    await shot(page, 'profile-guest', testInfo);
  });

  for (const [key, label, content] of TABS) {
    test(`?tab=${key} answers 200, opens the ${label} tab and fits the screen`, async ({ page }, testInfo) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const response = await page.goto(`/profile?tab=${key}`);
      expect(response?.status()).toBe(200);
      await waitForApp(page);
      await expectGuest(page);
      await expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByText(content, { exact: true })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect(errors).toEqual([]);
      await shot(page, `profile-${key}`, testInfo);
    });
  }

  test('all five tabs are on screen and switch by clicking', async ({ page }) => {
    await page.goto('/profile');
    await waitForApp(page);
    await expect(page.getByRole('tab')).toHaveCount(TABS.length);
    const width = page.viewportSize()!.width;
    for (const [, label, content] of TABS) {
      const box = await tab(page, label).boundingBox();
      expect(box!.x, `${label} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${label} right edge`).toBeLessThanOrEqual(width);
      await tab(page, label).click();
      await expect(tab(page, label)).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByText(content, { exact: true })).toBeVisible();
    }
  });
});

test.describe('guest activity', () => {
  test('saves, follows and reviews from this browser are listed and counted', async ({ page }) => {
    const review = { id: 'rv-1', authorId: 'u-you', target: { type: 'dish', id: PERCH_ID }, rating: 4, text: 'Crisp skin and plenty of smoke.', createdAt: '2026-12-01', photos: [] };
    await openWith(page, '/profile', { [SUPABASE_KEY]: { savedRestaurants: [TIDE_ID], savedDishes: [PERCH_ID], followingRestaurants: [TIDE_ID], userReviews: [review] } });
    await expect(page.getByLabel('Profile statistics').locator('> div')).toHaveText(['1Reviews', '0Photos', '0Followers', '1Following']);
    await expect(page.getByRole('article')).toContainText(review.text);
    await expect(page.getByRole('article')).toContainText('Birch-grilled perch');
    await tab(page, 'Following').click();
    await expect(page.getByRole('main').getByRole('link', { name: /Tide & Timber/ })).toBeVisible();
    await tab(page, 'Saved').click();
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(page.getByRole('article').first()).toContainText('Tide & Timber');
    await expect(page.getByRole('article').last()).toContainText('Birch-grilled perch');
  });

  test('settings work: the default city and compact cards survive a reload', async ({ page }) => {
    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    await page.getByLabel('Default city').selectOption({ label: TALLINN });
    await page.getByRole('switch', { name: 'Compact cards' }).click();
    await page.reload();
    await waitForApp(page);
    await expect(page.getByLabel('Default city').locator('option:checked')).toHaveText(TALLINN);
    await expect(page.getByRole('switch', { name: 'Compact cards' })).toHaveAttribute('aria-checked', 'true');
  });

  test('reset clears the Supabase-mode storage only; the Demo data stays exactly as it was', async ({ page }) => {
    const demo = { citySlug: 'tallinn', savedRestaurants: ['r-x'], points: 999 };
    await openWith(page, '/profile?tab=settings', { [DEMO_KEY]: demo, [SUPABASE_KEY]: { savedRestaurants: [TIDE_ID], points: 50 }, unrelated: { keep: true } });
    const before = await stored(page, DEMO_KEY);
    expect(await stored(page, SUPABASE_KEY)).toContain(TIDE_ID);

    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reset local data' }).click()]);
    await waitForApp(page);
    // The app writes its key again after the reload, with the empty starting state.
    await expect.poll(async () => JSON.parse((await stored(page, SUPABASE_KEY)) ?? '{}')).toMatchObject({ savedRestaurants: [], points: 0 });
    expect(await stored(page, DEMO_KEY)).toBe(before);
    expect(await stored(page, 'unrelated')).toBe('{"keep":true}');
    await tab(page, 'Saved').click();
    await expect(page.getByText('Nothing saved', { exact: true })).toBeVisible();
  });
});
