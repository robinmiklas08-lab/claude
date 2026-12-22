import { expect, test } from './fixtures';
import { PARNU_RESTAURANTS, dishCards, openDishes, optionStates, restaurantCards, restaurantNames, waitForApp } from './helpers';

// The fictional rows in the stub carry "trap" values in the seed columns (rating_seed 4.9, review_count_seed 312,
// follower_count_seed 1500). The app must never ask for those columns, and none of those numbers may reach the
// visitor: not in the rendered DOM, not in the raw HTML, not in the RSC payload that Next streams to the browser.

const PAGES = ['/', '/search', '/search?type=dishes', '/search?q=tide'];
const SEED_COLUMNS = /rating_seed|review_count_seed|follower_count_seed|_seed/;
// Standalone numbers only: "4.9", "312" and "1500" must not appear as a value (ids, hashes and class names such as w-1500 don't count).
const TRAP_NUMBERS = /(?<![\w.#-])(4\.9|312|1500)(?![\w.-])/;

async function bodies(request: import('@playwright/test').APIRequestContext, url: string) {
  const html = await (await request.get(url)).text();
  const rsc = await (await request.get(url, { headers: { RSC: '1' } })).text();
  return { html, rsc };
}

test.describe('seed values never reach the visitor', () => {
  for (const url of PAGES) {
    test(`unrated data: DOM, HTML and RSC payload of ${url} are free of seed values`, async ({ page, request, stub }) => {
      await page.goto(url);
      await waitForApp(page);
      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(TRAP_NUMBERS);
      const { html, rsc } = await bodies(request, url);
      expect(html).not.toMatch(SEED_COLUMNS);
      expect(rsc).not.toMatch(SEED_COLUMNS);
      expect(html).not.toMatch(TRAP_NUMBERS);
      expect(rsc).not.toMatch(TRAP_NUMBERS);
      // The stub row for Quiet Harbour has rating_avg 4.8 with no reviews: that is not a rating either.
      // (A bare "4.8" can appear in SVG path data, so look for it as a rating value.)
      const asRating = /rating\w*\\?"\s*:\s*4\.8|Rated 4\.8/;
      expect(html).not.toMatch(asRating);
      expect(rsc).not.toMatch(asRating);
      await stub.expectNoFlags();
    });
  }

  test('the app never selects a seed column, never uses select=*, and only reads', async ({ page, stub, appServer }) => {
    await appServer.restart();
    await stub.reset();
    for (const url of PAGES) {
      await page.goto(url);
      await waitForApp(page);
    }
    const log = await stub.log();
    expect(log.requests.length).toBeGreaterThan(0);
    for (const r of log.requests) {
      expect(r.method).toBe('GET');
      expect(r.query).not.toMatch(SEED_COLUMNS);
      expect(r.query).not.toContain('select=*');
    }
    expect(log.flags).toEqual([]);
  });

  test('the same holds once real ratings exist (the real values show, the seeded ones still do not)', async ({ page, request, stub, appServer }) => {
    await stub.rated(true);
    await appServer.restart();
    await page.goto('/');
    await waitForApp(page);
    await expect(page.locator('[data-card]', { hasText: 'Tide & Timber' })).toContainText('4.6');
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(TRAP_NUMBERS);
    const { html, rsc } = await bodies(request, '/');
    // Positive control: the scan can see rating values when they are real.
    expect(rsc).toMatch(/rating\w*\\?"\s*:\s*4\.6/);
    for (const body of [html, rsc]) {
      expect(body).not.toMatch(SEED_COLUMNS);
      expect(body).not.toMatch(TRAP_NUMBERS);
    }
    await openDishes(page);
    expect(await page.locator('body').innerText()).not.toMatch(TRAP_NUMBERS);
  });
});

test.describe('only real reviews make a rating', () => {
  test('a restaurant with a rating_avg but zero reviews reads as unrated everywhere', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const harbour = page.locator('[data-card]', { hasText: 'Quiet Harbour' });
    await expect(harbour).toContainText('No ratings yet');
    await expect(harbour).not.toContainText('4.8');
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expect(page.locator('[data-pin]', { hasText: '–' })).toHaveCount(4);
    await expect(page.locator('[data-pin][aria-label^="Quiet Harbour"]')).toHaveAttribute('aria-label', /no ratings yet/);
  });

  test('no card shows a zero, a star row or a review count while nothing is rated', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    for (const card of await restaurantCards(page).all()) {
      await expect(card).not.toContainText(/\b0\.0\b|\(0\)|0 reviews/);
      await expect(card.locator('[aria-label^="Rated"]')).toHaveCount(0);
    }
    await openDishes(page);
    for (const card of await dishCards(page).all()) {
      await expect(card).not.toContainText(/\b0\.0\b|\(0\)|0 reviews/);
    }
  });

  test('Highest rated / Most reviewed never reorder unrated lists: the sorts are disabled and the order stays', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const sort = page.getByLabel('Sort by');
    const states = await optionStates(sort);
    expect(states.find((o) => o.label.startsWith('Highest rated'))?.disabled).toBe(true);
    expect(states.find((o) => o.label.startsWith('Most reviewed'))?.disabled).toBe(true);
    await expect(sort).toHaveValue('recommended');
    await expect(restaurantNames(page)).toHaveText(PARNU_RESTAURANTS);
  });

  test('ratings of one dish never leak onto its restaurant or onto other dishes', async ({ page, stub, appServer }) => {
    await stub.rated(true); // Tide & Timber 4.6 (12), Birch-grilled perch 4.4 (5)
    await appServer.restart();
    await page.goto('/');
    await waitForApp(page);
    await openDishes(page);
    const perch = page.locator('article', { hasText: 'Birch-grilled perch' });
    await expect(perch).toContainText('4.4');
    await expect(perch).not.toContainText('4.6');
    await expect(perch).toContainText('5');
    for (const other of ['Smoked pike', 'Barley risotto', 'Ember ribeye', 'Harbour chowder']) {
      await expect(page.locator('article', { hasText: other })).toContainText('No ratings yet');
    }
  });
});
