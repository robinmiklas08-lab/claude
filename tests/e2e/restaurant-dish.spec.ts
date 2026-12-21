import { expect, test } from '@playwright/test';
import { DISH, RESTAURANT, expectNoHorizontalOverflow, waitForApp } from './helpers';

test.describe('Restaurant details', () => {
  test('follow toggles its pressed state', async ({ page }) => {
    await page.goto(`/restaurant/${RESTAURANT.slug}`);
    await waitForApp(page);
    const follow = page.getByRole('button', { name: /^(Follow|Following)$/ });
    const before = await follow.getAttribute('aria-pressed');
    await follow.click();
    await expect(follow).not.toHaveAttribute('aria-pressed', before!);
    await expectNoHorizontalOverflow(page);
  });

  test('save adds the restaurant to Profile > Saved', async ({ page }) => {
    await page.goto(`/restaurant/${RESTAURANT.slug}`);
    await waitForApp(page);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await save.click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved to your list' })).toBeVisible();
    await page.goto('/profile?tab=saved');
    await waitForApp(page);
    await expect(page.getByText(RESTAURANT.name).first()).toBeVisible();
  });

  test('share button is present and labelled', async ({ page }) => {
    await page.goto(`/restaurant/${RESTAURANT.slug}`);
    await waitForApp(page);
    await expect(page.getByRole('button', { name: 'Share restaurant' })).toBeVisible();
  });

  test('share copies the link and says so, when the Web Share API is unavailable', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });
    await page.goto(`/restaurant/${RESTAURANT.slug}`);
    await waitForApp(page);
    await page.getByRole('button', { name: 'Share restaurant' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Link copied to clipboard' })).toBeVisible();
  });
});

test.describe('Dish details', () => {
  test('shows the dish and its restaurant context', async ({ page }) => {
    await page.goto(`/dish/${DISH.id}`);
    await waitForApp(page);
    await expect(page.getByRole('heading', { name: DISH.name })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
