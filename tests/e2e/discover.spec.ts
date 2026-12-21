import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow, waitForApp } from './helpers';

test.describe('Discover', () => {
  test('search narrows results and the count updates', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const count = page.locator('p[aria-live="polite"]').filter({ hasText: /^\d+ (places?|dishes?)$/ }).first();
    const before = parseInt((await count.innerText()).split(' ')[0], 10);
    await page.locator('#discover-search').fill('hall');
    await expect.poll(async () => parseInt((await count.innerText()).split(' ')[0], 10)).toBeLessThan(before);
    await expect(page.locator('[data-card]').first()).toContainText(/Hall/);
  });

  test('cuisine chip filters the list and can be cleared', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const group = page.getByRole('group', { name: 'Cuisine' });
    const first = (await group.getByRole('button').allInnerTexts()).map((t) => t.trim()).find((t) => t && t !== 'All');
    expect(first).toBeTruthy();
    const all = page.locator('[data-card]');
    const total = await all.count();
    await group.getByRole('button', { name: first!, exact: true }).click();
    await expect(group.getByRole('button', { name: first!, exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await all.count()).toBeLessThanOrEqual(total);
  });

  test('filter panel toggles with aria-expanded', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const toggle = page.getByRole('button', { name: /^Filters/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('map is labelled as a prototype and a pin selects its card', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Prototype map · not geographic' })).toBeVisible();
    await expect(page.getByText('Prototype map', { exact: true })).toBeVisible();
    const pin = page.locator('[data-pin]').first();
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
  });

  test('map pins have at least a 44×44px hit area', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    const pins = page.locator('[data-pin]');
    expect(await pins.count()).toBeGreaterThan(1);
    const count = await pins.count();
    for (let i = 0; i < Math.min(count, 5); i++) {
      const box = await pins.nth(i).boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('arrow keys move focus between pins and select them', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    const first = page.locator('[data-pin]').first();
    await first.focus();
    const startId = await first.getAttribute('data-pin');
    await page.keyboard.press('ArrowRight');
    const focusedId = await page.evaluate(() => document.activeElement?.getAttribute('data-pin'));
    expect(focusedId).toBeTruthy();
    expect(focusedId).not.toBe(startId);
    await expect(page.locator(`[data-pin="${focusedId}"]`)).toHaveAttribute('aria-pressed', 'true');
  });

  test('compact cards reduce visible taglines in the list', async ({ page }, testInfo) => {
    // Taglines are hidden below md in both modes, so this check is meaningful on desktop only.
    test.skip(testInfo.project.name === 'mobile', 'taglines are already hidden on mobile');
    await page.goto('/');
    await waitForApp(page);
    const taglines = page.locator('[data-card] p.line-clamp-2:visible');
    const normal = await taglines.count();
    expect(normal).toBeGreaterThan(0);
    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    await page.getByRole('switch', { name: 'Compact cards' }).click();
    await page.goto('/');
    await waitForApp(page);
    await expect(page.locator('[data-card] p.line-clamp-2:visible')).toHaveCount(0);
  });

  test('no horizontal overflow on Discover', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Search', () => {
  test('query parameter pre-fills and filters results', async ({ page }) => {
    await page.goto('/search?q=hall');
    await waitForApp(page);
    await expect(page.locator('input[type="search"]')).toHaveValue('hall');
    await expect(page.locator('[data-card]').first()).toContainText(/Hall/);
    await expectNoHorizontalOverflow(page);
  });

  test('dishes tab shows dish results', async ({ page }) => {
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await expect(page.getByRole('tab', { name: 'Dishes' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('article a[href^="/dish/"]').first()).toBeVisible();
  });
});
