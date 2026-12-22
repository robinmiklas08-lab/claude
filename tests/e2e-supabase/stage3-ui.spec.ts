import { expect, test } from './fixtures';
import {
  PARNU_DISHES, PARNU_RESTAURANTS, dishCards, dishNames, openDishes, openFilters, optionStates, overlaps, restaurantCards, restaurantNames, resultCount, shot, sortSelect, waitForApp,
} from './helpers';

// Stage 3 behaviour in Supabase mode: Demo badges and notice, "No ratings yet", Unavailable labels, slug links and
// disabled rating filters/sorts. Rated data is switched on only inside the last describe (with a cold cache before and after).

test.describe('unrated catalogue', () => {
  test('every restaurant card says "No ratings yet": no stars, no 0.0, no review counts, and a seeded rating_avg without reviews is ignored', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
    for (const card of await restaurantCards(page).all()) {
      await expect(card).toContainText('No ratings yet');
      await expect(card).not.toContainText('0.0');
      await expect(card).not.toContainText('reviews');
      await expect(card.locator('[aria-label^="Rated"]')).toHaveCount(0);
    }
    // Quiet Harbour has rating_avg 4.8 but zero reviews in the stub.
    await expect(page.locator('[data-card]', { hasText: 'Quiet Harbour' })).not.toContainText('4.8');
    await shot(restaurantCards(page).first(), 'card-restaurant-unrated', testInfo);
  });

  test('the Demo notice shows once, and every card carries a Demo badge', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(page.getByText('Demo data: fictional restaurants')).toHaveCount(1);
    await expect(restaurantCards(page).getByText('Demo', { exact: true })).toHaveCount(4);
    await openDishes(page);
    await expect(dishCards(page).getByText('Demo', { exact: true })).toHaveCount(5);
    await expect(page.getByText('Demo data: fictional restaurants')).toHaveCount(1);
  });

  test('the Demo badge never covers the Open/Closed pill, the Unavailable label or the save button', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-10T09:00:00Z'));
    await page.goto('/');
    await waitForApp(page);
    for (const card of await restaurantCards(page).all()) {
      const badge = card.getByText('Demo', { exact: true });
      await expect(badge).toBeVisible();
      expect(await overlaps(badge, card.getByText(/^(Open now|Closed)$/))).toBe(false);
      expect(await overlaps(badge, card.getByRole('button', { name: /^Save / }))).toBe(false);
    }
    await openDishes(page);
    for (const card of await dishCards(page).all()) {
      const badge = card.getByText('Demo', { exact: true });
      expect(await overlaps(badge, card.getByText('Unavailable', { exact: true }))).toBe(false);
      expect(await overlaps(badge, card.getByRole('button', { name: /^Save / }))).toBe(false);
    }
  });

  test('dishes: only the unavailable one is labelled, and all say "No ratings yet"', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    await openDishes(page);
    await expect(dishNames(page)).toHaveText(PARNU_DISHES);
    await expect(page.getByText('Unavailable', { exact: true })).toHaveCount(1);
    await expect(page.locator('article', { hasText: 'Smoked pike' }).getByText('Unavailable', { exact: true })).toBeVisible();
    for (const card of await dishCards(page).all()) {
      await expect(card).toContainText('No ratings yet');
      await expect(card).not.toContainText('0.0');
    }
    await shot(dishCards(page).nth(1), 'card-dish-unavailable', testInfo);
  });

  test('dish cards link by slug and every link resolves', async ({ page, request }) => {
    await page.goto('/');
    await waitForApp(page);
    await openDishes(page);
    const hrefs = await page.locator('article a[href^="/dish/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href') ?? ''))]);
    expect(hrefs.sort()).toEqual([
      '/dish/demo-barley-risotto', '/dish/demo-birch-grilled-perch', '/dish/demo-ember-ribeye', '/dish/demo-harbour-chowder', '/dish/demo-smoked-pike',
    ]);
    for (const href of hrefs) {
      expect((await request.get(href)).status(), href).toBe(200);
    }
  });

  test('clicking a dish opens its page by slug', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await openDishes(page);
    await page.getByRole('link', { name: 'Smoked pike' }).first().click();
    await expect(page).toHaveURL(/\/dish\/demo-smoked-pike$/);
  });

  test('rating filters and rating sorts are disabled, explained, and cannot be applied', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    await openFilters(page);
    const rating = page.locator('fieldset', { hasText: 'Restaurant rating' });
    await expect(rating.getByRole('button', { name: 'Any' })).toBeEnabled();
    await expect(rating.getByRole('button', { name: '4.0+' })).toBeDisabled();
    await expect(rating.getByRole('button', { name: '4.5+' })).toBeDisabled();
    await expect(rating).toContainText('Available once guests have rated');
    expect(await optionStates(sortSelect(page))).toEqual([
      { label: 'Recommended', disabled: false },
      { label: 'Nearest to me (location needed)', disabled: true },
      { label: 'Highest rated (no ratings yet)', disabled: true },
      { label: 'Most reviewed (no ratings yet)', disabled: true },
    ]);
    await rating.getByRole('button', { name: '4.5+' }).click({ force: true });
    await expect(resultCount(page)).toHaveText('4 places');
    await shot(page.locator('fieldset', { hasText: 'Restaurant rating' }), 'filters-rating-disabled', testInfo);
    await openDishes(page);
    const dishRating = page.locator('fieldset', { hasText: 'Dish rating' });
    await expect(dishRating.getByRole('button', { name: '4.0+' })).toBeDisabled();
    await expect(dishRating).toContainText('Available once guests have rated');
    expect((await optionStates(sortSelect(page))).filter((o) => o.disabled).map((o) => o.label)).toEqual([
      'Nearest to me (location needed)', 'Highest rated (no ratings yet)', 'Most reviewed (no ratings yet)',
    ]);
  });

  test('the same holds on Search', async ({ page }) => {
    await page.goto('/search');
    await waitForApp(page);
    await expect(page.getByText('Demo data: fictional restaurants')).toBeVisible();
    await expect(restaurantCards(page).first()).toContainText('No ratings yet');
    await openFilters(page);
    await expect(page.locator('fieldset', { hasText: 'Restaurant rating' }).getByRole('button', { name: '4.0+' })).toBeDisabled();
  });
});

test.describe('once something has a real rating', () => {
  // Each test switches the ratings on and starts the app cold (the app caches backend reads for 60 s); the `stub`
  // fixture restores the unrated data and restarts the app afterwards.
  test.beforeEach(async ({ stub, appServer }) => {
    await stub.rated(true);
    await appServer.restart();
  });

  test('only rated items show stars and counts; filters and sorts switch on', async ({ page }, testInfo) => {
    await page.goto('/');
    await waitForApp(page);
    const tide = page.locator('[data-card]', { hasText: 'Tide & Timber' });
    await expect(tide).toContainText('4.6');
    await expect(tide).toContainText('12 reviews');
    await expect(tide).not.toContainText('No ratings yet');
    await expect(tide.locator('[aria-label="Rated 4.6 out of 5"]')).toHaveCount(1);
    for (const other of ['Birch & Barley', 'Quiet Harbour', 'Salt & Ember']) {
      await expect(page.locator('[data-card]', { hasText: other })).toContainText('No ratings yet');
    }
    await shot(tide.locator('article'), 'card-restaurant-rated', testInfo);

    await openFilters(page);
    const rating = page.locator('fieldset', { hasText: 'Restaurant rating' });
    await expect(rating.getByRole('button', { name: '4.0+' })).toBeEnabled();
    await expect(rating).not.toContainText('Available once guests have rated');
    expect((await optionStates(sortSelect(page))).filter((o) => o.disabled).map((o) => o.label)).toEqual(['Nearest to me (location needed)']);

    await sortSelect(page).selectOption('rating');
    await expect(restaurantNames(page).first()).toHaveText('Tide & Timber');
    await sortSelect(page).selectOption('reviews');
    await expect(restaurantNames(page).first()).toHaveText('Tide & Timber');
    await rating.getByRole('button', { name: '4.0+' }).click();
    await expect(restaurantNames(page)).toHaveText(['Tide & Timber']);
    await expect(page.getByLabel('Active filters')).toContainText('4.0+ rating');
    await expect(resultCount(page)).toHaveText('1 place');
  });

  test('the map pin shows the rating only for the rated venue', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    const pins = page.locator('[data-pin]');
    await expect(pins).toHaveCount(4);
    await expect(page.locator('[data-pin]', { hasText: '4.6' })).toHaveAttribute('aria-label', /Tide & Timber, rated 4\.6/);
    await expect(page.locator('[data-pin]', { hasText: '–' })).toHaveCount(3);
  });

  test('dishes: the rated dish shows stars and its count, the others stay unrated', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await openDishes(page);
    const perch = page.locator('article', { hasText: 'Birch-grilled perch' });
    await expect(perch).toContainText('4.4');
    await expect(perch).not.toContainText('No ratings yet');
    await expect(page.locator('article', { hasText: 'Smoked pike' })).toContainText('No ratings yet');
    await expect(page.getByText('No ratings yet')).toHaveCount(4);
    await openFilters(page);
    await expect(page.locator('fieldset', { hasText: 'Dish rating' }).getByRole('button', { name: '4.0+' })).toBeEnabled();
    await sortSelect(page).selectOption('rating');
    await expect(dishNames(page).first()).toHaveText('Birch-grilled perch');
  });

  test('the seeded values never show, even when real ratings exist', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(page.locator('body')).not.toContainText(/4\.9|312|1500/);
  });
});
