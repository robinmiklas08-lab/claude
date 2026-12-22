import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { expectNoHorizontalOverflow, shot, waitForApp } from './helpers';

// /rewards used to answer HTTP 500 without a published restaurant, and its wallet buttons failed silently for a
// restaurant without a loyalty programme. Both came from always using the first restaurant in the list.
const WALLETS = ['Add to Apple Wallet', 'Save to Google Wallet'];
const EMPTY_TITLE = 'No wallet cards yet';

const walletButtons = (page: Page) => page.getByRole('button', { name: /Wallet/ });

/** Uncaught errors, including rejected promises in click handlers, which show nothing on the page. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function expectPageWithoutWallet(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every visit adds up');
  await expect(page.getByText(EMPTY_TITLE, { exact: true })).toBeVisible();
  await expect(walletButtons(page)).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText(/undefined|NaN/);
  await expectNoHorizontalOverflow(page);
}

test.describe('rewards page', () => {
  test('no published restaurant: answers 200 and shows no wallet buttons', async ({ page, stub, appServer }, testInfo) => {
    const errors = collectErrors(page);
    await stub.mode('restaurants', 'empty');
    await stub.mode('dishes', 'empty');
    await appServer.restart(); // cold cache: the page must really see the empty list
    const response = await page.goto('/rewards');
    expect(response?.status()).toBe(200);
    await waitForApp(page);
    expect(await stub.hits('restaurants')).toBeGreaterThan(0);
    await expectPageWithoutWallet(page);
    expect(errors).toEqual([]);
    await stub.expectNoFlags();
    await shot(page, 'rewards-no-restaurants', testInfo);
  });

  test('restaurants without a loyalty card: answers 200 and offers no button that cannot work', async ({ page, stub }, testInfo) => {
    const errors = collectErrors(page);
    const response = await page.goto('/rewards');
    expect(response?.status()).toBe(200);
    // The restaurants did arrive; they just have no loyalty programme.
    expect(await response!.text()).toContain('Quiet Harbour');
    await waitForApp(page);
    await expectPageWithoutWallet(page);
    expect(errors).toEqual([]);
    await stub.expectNoFlags();
    await shot(page, 'rewards-no-loyalty', testInfo);
  });

  // The database has no loyalty programmes yet, so the server cannot send one. The test adds one to the data of a real
  // in-app navigation to /rewards. It goes to a restaurant that is not first in the list: the page must look for it.
  test('a restaurant with a loyalty card further down the list: both wallet buttons use it and work', async ({ page }) => {
    const errors = collectErrors(page);
    let order: string[] = [];
    await page.route((url) => url.pathname === '/rewards', async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      const body = await response.text();
      const names = [...body.matchAll(/"slug":"[^"]*","name":"([^"]*)","tagline"/g)].map((m) => m[1]);
      if (names.length > 0) order = names;
      const changed = body.replace('"name":"Quiet Harbour","tagline"', '"loyalty":{"rewardLabel":"Free soup","stampsForReward":6},"name":"Quiet Harbour","tagline"');
      await route.fulfill({ response, body: changed });
    });
    await page.goto('/');
    await waitForApp(page);
    await page.locator('a[href="/rewards"]:visible').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every visit adds up');
    expect(order.indexOf('Quiet Harbour')).toBeGreaterThan(0);

    await expect(page.getByText(EMPTY_TITLE, { exact: true })).toHaveCount(0);
    await expect(walletButtons(page)).toHaveCount(WALLETS.length);
    for (const label of WALLETS) {
      const button = walletButtons(page).filter({ hasText: label });
      await expect(button).toContainText('Quiet Harbour card');
      await button.click();
      await expect(page.getByRole('status').filter({ hasText: `${label} preview only (0/6)` })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});
