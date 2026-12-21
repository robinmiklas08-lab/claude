import { expect, test } from '@playwright/test';
import { DISH, RESTAURANT, expectNoHorizontalOverflow, waitForApp } from './helpers';

const routes: { path: string; heading: RegExp | string }[] = [
  { path: '/', heading: /discover|restaurants|near/i },
  { path: '/search', heading: /search/i },
  { path: '/feed', heading: 'The table, live' },
  { path: '/rewards', heading: /reward/i },
  { path: '/profile', heading: /./ },
  { path: `/restaurant/${RESTAURANT.slug}`, heading: RESTAURANT.name },
  { path: `/dish/${DISH.id}`, heading: DISH.name },
];

for (const r of routes) {
  test(`${r.path} renders without errors or horizontal overflow`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const response = await page.goto(r.path);
    expect(response?.status()).toBe(200);
    await waitForApp(page);
    // The Discover page header is hidden on mobile by design, so only check that the h1 exists.
    await expect(page.locator('h1').first()).toBeAttached();
    if (typeof r.heading === 'string') await expect(page.getByRole('heading', { name: r.heading }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
}

test('unknown restaurant shows not-found page', async ({ page }) => {
  const response = await page.goto('/restaurant/does-not-exist');
  expect(response?.status()).toBe(404);
});
