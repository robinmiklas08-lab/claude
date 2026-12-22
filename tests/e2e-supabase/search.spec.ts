import { expect, test } from './fixtures';
import {
  PARNU_DISHES, PARNU_RESTAURANTS, TALLINN, TALLINN_DISHES, TALLINN_RESTAURANTS,
  chooseCity, dishNames, expectNoHorizontalOverflow, openDishes, openFilters, resultCount, restaurantNames, shot, waitForApp,
} from './helpers';

// Search page (same engine as Discover) against the loopback stub. The URL parameters q and type only seed the initial state.

test.describe('Search: URL parameters', () => {
  test('?q= pre-fills the box and filters restaurants', async ({ page }, testInfo) => {
    await page.goto('/search?q=tide');
    await waitForApp(page);
    await expect(page.locator('input[type="search"]')).toHaveValue('tide');
    await expect(restaurantNames(page)).toHaveText(['Tide & Timber']);
    await expect(resultCount(page)).toHaveText('1 place');
    await expectNoHorizontalOverflow(page);
    await shot(page, 'search-q', testInfo);
  });

  test('?q= matches cuisine and ignores case and accents', async ({ page }) => {
    await page.goto('/search?q=NORDIC');
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley']); // Pärnu only; the Nordic place in Tallinn is another city
  });

  test('?type=dishes opens the Dishes tab with the city\'s dishes', async ({ page }, testInfo) => {
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await expect(page.getByRole('tab', { name: 'Dishes' })).toHaveAttribute('aria-selected', 'true');
    await expect(dishNames(page)).toHaveText(PARNU_DISHES);
    await expect(resultCount(page)).toHaveText('5 dishes');
    await shot(page, 'search-dishes', testInfo);
  });

  test('?type=dishes&q= combines both', async ({ page }) => {
    await page.goto('/search?type=dishes&q=risotto');
    await waitForApp(page);
    await expect(page.locator('input[type="search"]')).toHaveValue('risotto');
    await expect(dishNames(page)).toHaveText(['Barley risotto']);
  });

  test('an unknown type falls back to Restaurants', async ({ page }) => {
    await page.goto('/search?type=nonsense');
    await waitForApp(page);
    await expect(page.getByRole('tab', { name: 'Restaurants' })).toHaveAttribute('aria-selected', 'true');
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('a query with no match shows the empty state, and emptying the box restores the list', async ({ page }) => {
    await page.goto('/search?q=zzz-nothing');
    await waitForApp(page);
    await expect(page.getByText('No restaurants found')).toBeVisible();
    await page.locator('input[type="search"]').fill('');
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('a URL query is harmless text: markup in it is not interpreted', async ({ page }) => {
    await page.goto(`/search?q=${encodeURIComponent('<img src=x onerror=window.__xss=1>')}`);
    await waitForApp(page);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page.getByText('No restaurants found')).toBeVisible();
  });

  test('navigating between two search URLs re-seeds the box', async ({ page }) => {
    await page.goto('/search?q=tide');
    await waitForApp(page);
    await page.goto('/search?q=harbour');
    await waitForApp(page);
    await expect(page.locator('input[type="search"]')).toHaveValue('harbour');
    await expect(restaurantNames(page)).toHaveText(['Quiet Harbour']);
  });
});

test.describe('Search: typing, modes and filters', () => {
  test('typing narrows live and the mode switch keeps the query', async ({ page }) => {
    await page.goto('/search');
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await page.locator('input[type="search"]').fill('ember');
    await expect(restaurantNames(page)).toHaveText(['Salt & Ember']);
    await openDishes(page);
    await expect(dishNames(page)).toHaveText(['Ember ribeye']); // the dish name contains "ember"
    await expect(page.locator('input[type="search"]')).toHaveValue('ember');
  });

  test('dish search also matches the restaurant name', async ({ page }) => {
    await page.goto('/search?type=dishes&q=tide');
    await waitForApp(page);
    await expect(dishNames(page)).toHaveText(['Birch-grilled perch', 'Smoked pike']);
  });

  test('dish price bands filter by menu price', async ({ page }) => {
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await openFilters(page);
    const price = page.locator('fieldset', { hasText: 'Dish price' });
    await price.getByRole('button', { name: '€10–20' }).click();
    await expect(dishNames(page)).toHaveText(['Smoked pike', 'Barley risotto']);
    await price.getByRole('button', { name: '€35 and up' }).click();
    await expect(dishNames(page)).toHaveText(['Smoked pike', 'Barley risotto', 'Ember ribeye']);
    await price.getByRole('button', { name: '€10–20' }).click();
    await expect(dishNames(page)).toHaveText(['Ember ribeye']);
    await page.getByRole('button', { name: 'Clear all', exact: true }).click();
    await expect(dishNames(page)).toHaveText(PARNU_DISHES);
  });

  test('"open now" on dishes uses the restaurant hours', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-10T09:00:00Z'));
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await openFilters(page);
    await page.getByRole('switch', { name: 'Show only places open now' }).click();
    // Salt & Ember (closed all week) serves the ribeye.
    await expect(dishNames(page)).toHaveText(['Birch-grilled perch', 'Smoked pike', 'Barley risotto', 'Harbour chowder']);
    await expect(page.getByLabel('Active filters')).toContainText('Restaurant open now');
  });

  test('cuisine chips filter restaurants on the Search page too', async ({ page }) => {
    await page.goto('/search');
    await waitForApp(page);
    await page.getByRole('group', { name: 'Cuisine' }).getByRole('button', { name: 'Grill', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(['Salt & Ember']);
  });

  test('the city chosen on Discover decides what Search lists', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await chooseCity(page, TALLINN);
    await page.goto('/search');
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(TALLINN_RESTAURANTS);
    await openDishes(page);
    await expect(dishNames(page)).toHaveText(TALLINN_DISHES);
  });

  test('sort options and map/list toggle work on Search', async ({ page }) => {
    await page.goto('/search');
    await waitForApp(page);
    await expect(page.getByLabel('Sort by')).toHaveValue('recommended');
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expect(page.locator('[data-pin]')).toHaveCount(4);
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await openDishes(page);
    await expect(page.getByRole('button', { name: 'Map view', exact: true })).toHaveCount(0); // the map is for restaurants
  });
});

test.describe('Search: layouts', () => {
  test('no horizontal overflow with results, with the empty state and in dish mode', async ({ page }) => {
    for (const url of ['/search', '/search?q=zzz', '/search?type=dishes']) {
      await page.goto(url);
      await waitForApp(page);
      await expectNoHorizontalOverflow(page);
    }
  });

  test('Search never prompts for location', async ({ page }) => {
    let prompted = false;
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = () => { (window as unknown as { __geo?: boolean }).__geo = true; };
    });
    await page.goto('/search');
    await waitForApp(page);
    prompted = await page.evaluate(() => Boolean((window as unknown as { __geo?: boolean }).__geo));
    expect(prompted).toBe(false);
  });
});
