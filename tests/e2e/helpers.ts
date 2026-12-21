import { expect, type Page } from '@playwright/test';

export const RESTAURANT = { slug: 'hall-and-hearth', name: 'Hall & Hearth', id: 'r-hall-hearth' };
export const DISH = { id: 'd-hh-birch-lamb', name: 'Birch-smoked lamb loin' };

/** Fails the test if the page scrolls horizontally (layout overflow on narrow screens). */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
}

/** Waits for the client store to hydrate, which happens after mount. */
export async function waitForApp(page: Page) {
  await page.waitForLoadState('networkidle');
}
