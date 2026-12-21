import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow, waitForApp } from './helpers';

test.describe('Feed', () => {
  test('shows the community heading and renders without overflow', async ({ page }) => {
    await page.goto('/feed');
    await waitForApp(page);
    await expect(page.getByRole('heading', { name: 'The table, live' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Profile', () => {
  test('Edit profile is disabled with a clear note', async ({ page }) => {
    await page.goto('/profile');
    await waitForApp(page);
    const edit = page.getByRole('button', { name: 'Edit profile' });
    await expect(edit).toBeDisabled();
    await expect(page.getByText('Profile editing isn’t available yet.')).toBeVisible();
  });

  test('Notifications switch is disabled with a clear note', async ({ page }) => {
    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    await expect(page.getByRole('switch', { name: 'Notifications' })).toBeDisabled();
    await expect(page.getByText(/Not available yet/)).toBeVisible();
  });

  test('Compact cards switch toggles and persists across reloads', async ({ page }) => {
    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    const sw = page.getByRole('switch', { name: 'Compact cards' });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await waitForApp(page);
    await expect(page.getByRole('switch', { name: 'Compact cards' })).toHaveAttribute('aria-checked', 'true');
  });

  test('settings tab fits on mobile and desktop', async ({ page }) => {
    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    await expect(page.getByRole('tab', { name: 'Settings' })).toBeVisible();
    // Every profile tab must sit fully inside the viewport, not clipped at the edge.
    const width = page.viewportSize()!.width;
    for (const name of ['Reviews', 'Photos', 'Following', 'Saved', 'Settings']) {
      const box = await page.getByRole('tab', { name: new RegExp(`^${name}`) }).boundingBox();
      expect(box, name).not.toBeNull();
      expect(box!.x, `${name} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${name} right edge`).toBeLessThanOrEqual(width);
    }
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Rewards', () => {
  test('wallet buttons are marked as prototype', async ({ page }) => {
    await page.goto('/rewards');
    await waitForApp(page);
    const wallets = page.locator('button', { hasText: 'prototype, not signed' });
    await expect(wallets).toHaveCount(2);
  });

  test('wallet button reports preview only, not a real pass', async ({ page }) => {
    await page.goto('/rewards');
    await waitForApp(page);
    await page.locator('button', { hasText: 'prototype, not signed' }).first().click();
    await expect(page.getByRole('status').filter({ hasText: 'preview only' })).toBeVisible();
  });

  test('demo QR sheet says it is not scannable', async ({ page }) => {
    await page.goto('/rewards');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Show demo code' }).first().click();
    await expect(page.getByText('Demo code — not scannable.')).toBeVisible();
  });
});
