import { expect, test } from './fixtures';
import {
  COORDS, PARNU, PARNU_RESTAURANTS, TALLINN, TALLINN_RESTAURANTS,
  chooseCity, expectNoHorizontalOverflow, nearestFirst, openFilters, optionStates, restaurantCards, restaurantNames, resultCount, shot, sortSelect, waitForApp,
} from './helpers';

// Discover against the loopback stub (Supabase mode, fictional data). Open-now tests pin the clock so they never depend on the real time of day.

test.describe('Discover: city selection', () => {
  test('starts on the first city and lists only its restaurants', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(page.getByRole('region', { name: 'Your location' })).toContainText(PARNU);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await expect(resultCount(page)).toHaveText('4 places');
    await expect(page.getByPlaceholder(`Search restaurants in ${PARNU}`)).toBeVisible();
    await shot(page, 'discover-parnu', testInfo);
  });

  test('switching city swaps the list, the search placeholder and the cuisine chips; switching back restores them', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await chooseCity(page, TALLINN);
    await expect(restaurantNames(page)).toHaveText(TALLINN_RESTAURANTS);
    await expect(resultCount(page)).toHaveText('2 places');
    await expect(page.getByPlaceholder(`Search restaurants in ${TALLINN}`)).toBeVisible();
    await expect(page.getByRole('group', { name: 'Cuisine' }).getByRole('button')).toHaveText(['All', 'Italian', 'Nordic']);
    await expect(page.getByRole('radio', { name: TALLINN })).toHaveAttribute('aria-checked', 'true');
    await chooseCity(page, PARNU);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('the chosen city survives a reload', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await chooseCity(page, TALLINN);
    await page.reload();
    await waitForApp(page);
    await expect(page.getByRole('region', { name: 'Your location' })).toContainText(TALLINN);
    await expect(restaurantNames(page)).toHaveText(TALLINN_RESTAURANTS);
  });
});

test.describe('Discover: search, cuisine, price and open-now filters', () => {
  test('text search narrows the list, is accent- and case-insensitive, and the empty state offers a way out', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const search = page.locator('#discover-search');
    await search.fill('HARBOUR');
    await expect(restaurantNames(page)).toHaveText(['Quiet Harbour']);
    await expect(resultCount(page)).toHaveText('1 place');
    await search.fill('seafood'); // matches the cuisine, not the name
    await expect(restaurantNames(page)).toHaveText(['Quiet Harbour', 'Tide & Timber']);
    await search.fill('zzz-no-such-place');
    await expect(page.getByText('No restaurants found')).toBeVisible();
    await expect(resultCount(page)).toHaveText('0 places');
    // "Clear all filters" resets the filter groups but, by design, keeps the search text (so the list stays empty here).
    await expect(page.getByRole('button', { name: 'Clear all filters' })).toBeVisible();
    await search.fill('');
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('cuisine chips are multi-select and "All" clears them', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const group = page.getByRole('group', { name: 'Cuisine' });
    await expect(group.getByRole('button')).toHaveText(['All', 'Grill', 'Nordic', 'Seafood']);
    await group.getByRole('button', { name: 'Seafood', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(['Quiet Harbour', 'Tide & Timber']);
    await group.getByRole('button', { name: 'Nordic', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley', 'Quiet Harbour', 'Tide & Timber']);
    await expect(group.getByRole('button', { name: 'Seafood', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await group.getByRole('button', { name: 'All', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('price filter, its chip, removing the chip and "Clear all"', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await openFilters(page);
    const price = page.locator('fieldset', { hasText: 'Price' });
    await price.getByRole('button', { name: '€€', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley', 'Quiet Harbour']);
    await expect(price.getByRole('button', { name: '€€', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const chips = page.getByLabel('Active filters');
    await expect(chips).toContainText('€€');
    await price.getByRole('button', { name: '€€€', exact: true }).click(); // two price levels at once
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley', 'Quiet Harbour', 'Tide & Timber']);
    await page.getByRole('button', { name: 'Remove filter €€€' }).click();
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley', 'Quiet Harbour']);
    await page.getByRole('button', { name: 'Clear all', exact: true }).click();
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await expect(chips).toHaveCount(0);
  });

  test('open now hides the venue that is closed all week, and has a removable chip', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-10T09:00:00Z'));
    await page.goto('/');
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    await openFilters(page);
    await page.getByRole('switch', { name: 'Show only places open now' }).click();
    await expect(restaurantNames(page)).toHaveText(['Birch & Barley', 'Quiet Harbour', 'Tide & Timber']);
    await expect(page.getByLabel('Active filters')).toContainText('Open now');
    await page.getByRole('button', { name: 'Remove filter Open now' }).click();
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('open and closed pills follow the venue hours', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-10T09:00:00Z'));
    await page.goto('/');
    await waitForApp(page);
    const ember = page.locator('[data-card]', { hasText: 'Salt & Ember' });
    await expect(ember.getByText('Closed', { exact: true })).toBeVisible();
    await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' }).getByText('Open now', { exact: true })).toBeVisible();
  });
});

test.describe('Discover: sorting', () => {
  test('Recommended is the default and keeps a stable (name) order while nothing is rated', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(sortSelect(page)).toHaveValue('recommended');
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('"Nearest to me" needs a location', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const nearby = (await optionStates(sortSelect(page))).find((o) => o.label.startsWith('Nearest'));
    expect(nearby).toEqual({ label: 'Nearest to me (location needed)', disabled: true });
  });

  test.describe('with a location in Pärnu', () => {
    test.use({ geolocation: COORDS.inParnu, permissions: ['geolocation'] });

    test('distances appear on the cards and "Nearest to me" orders by real distance', async ({ page }) => {
      await page.goto('/');
      await waitForApp(page);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText('Near you');
      await expect(sortSelect(page).locator('option', { hasText: 'Nearest to me' })).toBeEnabled();
      await sortSelect(page).selectOption('nearby');
      await expect(restaurantNames(page)).toHaveText(nearestFirst(COORDS.inParnu));
      await expect(restaurantCards(page).first()).toContainText(/ away/);
      await openFilters(page);
      const distance = page.locator('fieldset', { hasText: 'Distance' });
      await distance.getByRole('button', { name: '1 km', exact: true }).click();
      // All four fictional venues are within 1 km of this spot, so the cap keeps them all and adds its chip.
      await expect(page.getByLabel('Active filters')).toContainText('Within 1 km');
      await expect(restaurantNames(page)).toHaveText(nearestFirst(COORDS.inParnu));
    });
  });

  test.describe('with a location in Tallinn', () => {
    test.use({ geolocation: COORDS.inTallinn, permissions: ['geolocation'] });

    test('the nearest city is selected automatically', async ({ page }) => {
      await page.goto('/');
      await waitForApp(page);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText(TALLINN);
      await expect(restaurantNames(page)).toHaveText(TALLINN_RESTAURANTS);
    });

    test('a manual city choice is not overridden by the location', async ({ page }) => {
      await page.goto('/');
      await waitForApp(page);
      await chooseCity(page, PARNU);
      await page.reload();
      await waitForApp(page);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText(PARNU);
      await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    });
  });

  test.describe('with a location far from every city', () => {
    test.use({ geolocation: COORDS.berlin, permissions: ['geolocation'] });

    test('says so and shows the real (long) distance to the selected city\'s venues, never an estimate', async ({ page }) => {
      await page.goto('/');
      await waitForApp(page);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText('Outside our cities');
      // Berlin to Pärnu is about 950 km: measured, not made up.
      await expect(restaurantCards(page).first()).toContainText(/\d+ km away/i); // the card text is CSS-uppercased
      const km = Number((await restaurantCards(page).first().innerText()).match(/(\d+) km away/i)?.[1]);
      expect(km).toBeGreaterThan(900);
      expect(km).toBeLessThan(1000);
      await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    });
  });

  test.describe('150 km rule (current behaviour, pinned so a change is noticed)', () => {
    test.use({ geolocation: COORDS.tartu, permissions: ['geolocation'] });

    test('a visitor about 125 km from Pärnu is treated as "near" it', async ({ page }) => {
      await page.goto('/');
      await waitForApp(page);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText(PARNU);
      await expect(page.getByRole('region', { name: 'Your location' })).toContainText('Near you');
    });
  });
});

test.describe('Discover: list and map views', () => {
  test('the map shows one pin per listed restaurant, a dash for unrated ones, and follows the filters', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Prototype map · not geographic' })).toBeVisible();
    const pins = page.locator('[data-pin]');
    await expect(pins).toHaveCount(4);
    for (const pin of await pins.all()) {
      await expect(pin).toHaveAttribute('aria-label', /no ratings yet/);
      await expect(pin).toHaveText('–');
    }
    await expect(page.getByText(/4 in list/i)).toBeVisible();
    await shot(page.getByRole('group', { name: 'Prototype map · not geographic' }), 'discover-map', testInfo);
    await page.getByRole('group', { name: 'Cuisine' }).getByRole('button', { name: 'Grill', exact: true }).click();
    await expect(page.getByText(/1 in list/i)).toBeVisible();
    await expect(page.locator('[data-card]')).toHaveCount(1);
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    await expect(page.locator('[data-pin]')).toHaveCount(0);
    await expect(restaurantNames(page)).toHaveText(['Salt & Ember']);
  });

  test('selecting a pin marks it pressed and highlights its card', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    const pin = page.locator('[data-pin]').first();
    const id = await pin.getAttribute('data-pin');
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[data-card="${id}"] article`)).toHaveClass(/ring-accent/);
  });
});

test.describe('Discover: layouts', () => {
  test('no horizontal overflow in the list, the map or with filters open', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await expectNoHorizontalOverflow(page);
    await openFilters(page);
    await expectNoHorizontalOverflow(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expectNoHorizontalOverflow(page);
  });

  test('desktop shows the top navigation, mobile shows the bottom navigation', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    const visibleNav = page.locator('nav[aria-label="Main"]:visible');
    await expect(visibleNav).toHaveCount(1);
    const box = await visibleNav.boundingBox();
    const viewport = page.viewportSize()!;
    if (testInfo.project.name === 'mobile') expect(box!.y).toBeGreaterThan(viewport.height / 2);
    else expect(box!.y).toBeLessThan(120);
  });

  test('taglines are hidden on phones and shown from tablet width up', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    const taglines = page.locator('[data-card] p.line-clamp-2:visible');
    if (testInfo.project.name === 'mobile') await expect(taglines).toHaveCount(0);
    else await expect(taglines).toHaveCount(4);
  });
});
