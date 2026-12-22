import fs from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { distanceKm } from '../../lib/geo';

/** The fictional catalogue served by the stub (see stub-data.mjs). */
export const PARNU = 'Pärnu (demo)';
export const TALLINN = 'Tallinn (demo)';
/** Name order, which is also the "Recommended" order while nothing is rated. */
export const PARNU_RESTAURANTS = ['Birch & Barley', 'Quiet Harbour', 'Salt & Ember', 'Tide & Timber'];
export const TALLINN_RESTAURANTS = ['Harju Kitchen', 'Old Town Pasta'];
/** Repository order: by restaurant id, then menu position (the stub's ids and positions follow the numbering). */
export const PARNU_DISHES = ['Birch-grilled perch', 'Smoked pike', 'Barley risotto', 'Ember ribeye', 'Harbour chowder'];
export const TALLINN_DISHES = ['Cacio e pepe', 'Rye pancakes'];
export const COORDS = {
  /** Next to Tide & Timber. */
  inParnu: { latitude: 58.3874, longitude: 24.4932 },
  inTallinn: { latitude: 59.437, longitude: 24.754 },
  /** About 125 km from Pärnu and 165 km from Tallinn: inside the 150 km rule for Pärnu only. */
  tartu: { latitude: 58.378, longitude: 26.729 },
  berlin: { latitude: 52.52, longitude: 13.405 },
} as const;
const PARNU_COORDS: Record<string, [number, number]> = {
  'Tide & Timber': [58.3874, 24.4932],
  'Birch & Barley': [58.3851, 24.4999],
  'Salt & Ember': [58.3889, 24.4921],
  'Quiet Harbour': [58.3862, 24.5011],
};

/** Restaurant names in list order. */
export const restaurantNames = (page: Page): Locator => page.locator('[data-card] a.font-serif');
/** Dish names in list order. */
export const dishNames = (page: Page): Locator => page.locator('article a.font-serif');
export const restaurantCards = (page: Page): Locator => page.locator('[data-card] article');
export const dishCards = (page: Page): Locator => page.locator('article:has(a[href^="/dish/"])');

export const resultCount = (page: Page): Locator =>
  page.locator('p[aria-live="polite"]').filter({ hasText: /^\d+ (place|places|dish|dishes)$/ }).first();

export async function waitForApp(page: Page) {
  await page.waitForLoadState('networkidle');
}

export async function openFilters(page: Page) {
  const toggle = page.getByRole('button', { name: /^Filters/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

export async function openDishes(page: Page) {
  await page.getByRole('tab', { name: 'Dishes' }).click();
}

export async function chooseCity(page: Page, name: string) {
  const choices = page.getByRole('radiogroup', { name: 'Choose city' });
  if (!(await choices.isVisible())) await page.getByRole('button', { name: /^Change/ }).click(); // the panel stays open after a choice
  await choices.getByRole('radio', { name }).click();
}

export const sortSelect = (page: Page): Locator => page.getByLabel('Sort by');
export const optionStates = (select: Locator) =>
  select.locator('option').evaluateAll((os) => os.map((o) => ({ label: (o.textContent ?? '').trim(), disabled: (o as HTMLOptionElement).disabled })));

/** Fails if the page scrolls horizontally. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
}

/** Expected "Nearest first" order of the Pärnu restaurants for a user at `from`. */
export function nearestFirst(from: { latitude: number; longitude: number }): string[] {
  return Object.entries(PARNU_COORDS)
    .map(([name, [lat, lng]]) => ({ name, km: distanceKm(from.latitude, from.longitude, lat, lng) }))
    .sort((a, b) => a.km - b.km)
    .map((r) => r.name);
}

/** True when two elements' boxes overlap. */
export async function overlaps(a: Locator, b: Locator): Promise<boolean> {
  if ((await a.count()) === 0 || (await b.count()) === 0) return false; // nothing to overlap with
  const [x, y] = await Promise.all([a.boundingBox(), b.boundingBox()]);
  if (!x || !y) return false;
  return x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
}

/** Saves a screenshot when RESTO_E2E_SHOTS names a folder (used for review; otherwise a no-op). */
export async function shot(target: Page | Locator, name: string, testInfo: TestInfo) {
  const dir = process.env.RESTO_E2E_SHOTS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await target.screenshot({ path: path.join(dir, `${name}-${testInfo.project.name}.png`) });
}
