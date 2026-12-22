import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { expectNoHorizontalOverflow, overlaps, PARNU, shot, TALLINN, waitForApp } from './helpers';

// Restaurant and dish pages in Supabase mode: honest "No ratings yet", Demo and Unavailable labels, the guest's own
// reviews, and the mobile header naming the real cities. Tide & Timber and Birch-grilled perch are the two items that
// `stub.rated(true)` gives real ratings; everything else is unrated.
const TIDE = '/restaurant/demo-tide-and-timber';
/** rating_avg is 4.8 in the stub, with zero reviews: still unrated. */
const QUIET_HARBOUR = '/restaurant/demo-quiet-harbour';
const PERCH = '/dish/demo-birch-grilled-perch';
/** is_available = false in the stub. */
const PIKE = '/dish/demo-smoked-pike';

const main = (page: Page) => page.getByRole('main');
/** The large photo at the top is the first box in the first section of the page. */
const hero = (page: Page) => main(page).locator('section').first().locator('> div').first();
const stars = (page: Page) => main(page).locator('[aria-label^="Rated"]');

async function open(page: Page, url: string) {
  const response = await page.goto(url);
  expect(response?.status()).toBe(200);
  await waitForApp(page);
}

async function postReview(page: Page, text: string) {
  await page.getByRole('radio', { name: '5 stars' }).click();
  await page.getByLabel('Your review').fill(text);
  await page.getByRole('button', { name: 'Post review' }).click();
}

test.describe('unrated items', () => {
  for (const [name, url] of [['restaurant', TIDE], ['restaurant with a rating_avg but no reviews', QUIET_HARBOUR], ['dish', PERCH]] as const) {
    test(`${name}: "No ratings yet", no stars and no 0.0`, async ({ page, stub }, testInfo) => {
      await open(page, url);
      await expect(main(page).locator('section').first().getByText('No ratings yet', { exact: true })).toBeVisible();
      await expect(stars(page)).toHaveCount(0);
      await expect(main(page)).not.toContainText(/0\.0|4\.8/);
      await expectNoHorizontalOverflow(page);
      await stub.expectNoFlags();
      await shot(page, `detail-${url.split('/').pop()}`, testInfo);
    });
  }

  test('restaurant Reviews tab: "No ratings yet", zero reviews and no demo wording', async ({ page }, testInfo) => {
    await open(page, TIDE);
    await page.getByRole('tab', { name: /^Reviews/ }).click();
    const card = main(page).locator('aside', { hasText: 'Restaurant rating' });
    await expect(card.getByText('No ratings yet', { exact: true })).toBeVisible();
    await expect(card).toContainText('0 reviews on RESTO');
    await expect(card.locator('li')).toHaveText(['50', '40', '30', '20', '10']); // the breakdown stays, all zero
    await expect(card).toContainText('reviews loaded on this page');
    await expect(card).not.toContainText('in this demo');
    await expect(main(page)).not.toContainText('0.0');
    await expect(stars(page)).toHaveCount(0);
    await expect(main(page).getByText('No reviews yet', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(card, 'detail-reviews-unrated', testInfo);
  });
});

test.describe('rated items', () => {
  test('real ratings still show stars, the number and the count', async ({ page, stub, appServer }) => {
    await stub.rated(true);
    await appServer.restart();
    await open(page, TIDE);
    const top = main(page).locator('section').first();
    await expect(top.getByLabel('Rated 4.6 out of 5')).toBeVisible();
    await expect(top).toContainText('12');
    await expect(top).not.toContainText('No ratings yet');
    await page.getByRole('tab', { name: /^Reviews/ }).click();
    const card = main(page).locator('aside', { hasText: 'Restaurant rating' });
    await expect(card.getByText('4.6', { exact: true }).first()).toBeVisible();
    await expect(card).toContainText('12 reviews on RESTO');
    await expect(card).not.toContainText('No ratings yet');
    await open(page, PERCH);
    await expect(main(page).locator('section').first().getByLabel('Rated 4.4 out of 5')).toBeVisible();
    await open(page, PIKE); // another dish on the same menu
    await expect(main(page).locator('section').first().getByText('No ratings yet', { exact: true })).toBeVisible();
  });
});

test.describe('labels on the large photo', () => {
  for (const [name, url] of [['restaurant', TIDE], ['available dish', PERCH]] as const) {
    test(`${name}: Demo badge, no Unavailable label`, async ({ page }) => {
      await open(page, url);
      await expect(hero(page).getByText('Demo', { exact: true })).toBeVisible();
      await expect(hero(page).getByText('Unavailable', { exact: true })).toHaveCount(0);
    });
  }

  test('unavailable dish: both labels, inside the photo and not on top of each other', async ({ page }, testInfo) => {
    await open(page, PIKE);
    const demo = hero(page).getByText('Demo', { exact: true });
    const unavailable = hero(page).getByText('Unavailable', { exact: true });
    await expect(demo).toBeVisible();
    await expect(unavailable).toBeVisible();
    expect(await overlaps(demo, unavailable)).toBe(false);
    const photo = (await hero(page).boundingBox())!;
    for (const label of [demo, unavailable]) {
      const box = (await label.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(photo.x);
      expect(box.y).toBeGreaterThanOrEqual(photo.y);
      expect(box.x + box.width).toBeLessThanOrEqual(photo.x + photo.width);
      expect(box.y + box.height).toBeLessThanOrEqual(photo.y + photo.height);
    }
    await shot(page, 'detail-dish-unavailable', testInfo);
  });
});

test.describe('the guest\'s own review', () => {
  test('is signed "Guest" on the dish page and in the profile', async ({ page }) => {
    await open(page, PERCH);
    await postReview(page, 'Crisp skin and plenty of smoke.');
    const review = page.getByRole('article').filter({ hasText: 'Crisp skin and plenty of smoke.' });
    await expect(review).toContainText('Guest');
    await expect(main(page)).not.toContainText('RESTO member');
    await expect(main(page).locator('section').first().getByLabel('Rated 5.0 out of 5')).toBeVisible();
    await open(page, '/profile?tab=reviews');
    await expect(review).toContainText('Guest');
    await expect(main(page)).not.toContainText('RESTO member');
  });

  test('is signed "Guest" on the restaurant page', async ({ page }) => {
    await open(page, TIDE);
    await page.getByRole('tab', { name: /^Reviews/ }).click();
    await postReview(page, 'Warm room and quick service.');
    await expect(page.getByRole('article').filter({ hasText: 'Warm room and quick service.' })).toContainText('Guest');
    await expect(main(page)).not.toContainText('RESTO member');
  });
});

test('the mobile header names the published cities, on one line', async ({ page }, testInfo) => {
  for (const url of ['/', '/profile', TIDE]) {
    await open(page, url);
    const line = page.locator('header').nth(1).locator('span').last();
    await expect(line).toHaveText(`${PARNU} · ${TALLINN}`);
    if (testInfo.project.name === 'mobile') {
      await expect(line).toBeVisible();
      expect((await line.boundingBox())!.height).toBeLessThanOrEqual(20);
    } else await expect(line).toBeHidden();
    await expect(page.locator('body')).not.toContainText(/Helsinki|Riga|Lisbon/);
    await expectNoHorizontalOverflow(page);
  }
});
