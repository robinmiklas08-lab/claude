import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test as base, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { formatHours, formatPrice, priceLabel } from '../../lib/format';
import { dishCards, dishNames, expectNoHorizontalOverflow, openDishes, restaurantCards, restaurantNames, resultCount, waitForApp } from '../e2e-supabase/helpers';

// Read-only checks of Discover, Search and the restaurant and dish pages on the Development project.
// The first tests check rules that must hold for any demo catalogue. The "demo seed" tests further down compare the pages
// with supabase/seed/step3_demo_seed.sql: they fail when Development holds anything else, which is a finding to look into.
// Saving, following and reviewing are not exercised, although today they only touch this browser's storage.

const APP_HOST = '127.0.0.1';
const REDIRECTS = [301, 302, 303, 307, 308];
/** The app's own layout asks this host for a stylesheet on every page. It is blocked too, but does not fail the test. */
const FONT_HOST = 'fonts.googleapis.com';
/** Ways out that page routing does not see. The app uses none of them. */
const REFUSED_APIS = ['Worker', 'SharedWorker', 'RTCPeerConnection', 'WebTransport'];

/**
 * Second layer on top of the browser switches in playwright.supabase-live.config.ts, which let the browser reach
 * 127.0.0.1 only. This one also records what was tried, so that the test fails. Entries hold no URL: it could contain a ref.
 *   - requests: only GET/HEAD to 127.0.0.1. Every redirect is refused, because Playwright does not route the request that
 *     follows one, and the app needs none.
 *   - WebSockets, workers of every kind and WebRTC: refused in every page, frame and popup. Service workers too: the
 *     config's `serviceWorkers: 'block'` only stops the registration, silently.
 */
async function lockBrowser(context: BrowserContext): Promise<string[]> {
  const blocked: string[] = [];
  await context.exposeBinding('__liveLockBlocked', (_source, api: string) => { blocked.push(api); });
  await context.addInitScript((apis) => {
    const scope = window as unknown as Record<string, unknown>;
    const report = scope.__liveLockBlocked as ((api: string) => void) | undefined;
    for (const api of apis) {
      const refused = function refused() {
        report?.(api);
        throw new Error(`${api} is blocked in the live suite`);
      };
      for (const name of [api, `webkit${api}`]) if (name in scope) Object.defineProperty(scope, name, { value: refused });
    }
    if (navigator.serviceWorker) {
      const register = () => {
        report?.('ServiceWorker');
        return Promise.reject(new Error('Service workers are blocked in the live suite'));
      };
      // On the object as well: Playwright's own silent block sits there and would hide the one on the prototype.
      for (const target of [ServiceWorkerContainer.prototype, navigator.serviceWorker]) Object.defineProperty(target, 'register', { value: register });
    }
  }, REFUSED_APIS);
  await context.routeWebSocket(/.*/, async (socket) => {
    // connectToServer() is never called, so nothing leaves the browser.
    blocked.push('WebSocket');
    await socket.close();
  });
  await context.route('**/*', async (route) => {
    const request = route.request();
    const host = new URL(request.url()).hostname;
    const refuse = (what: string) => { blocked.push(what); return route.abort(); };
    if (!['GET', 'HEAD'].includes(request.method())) return refuse(`${request.method()} request`);
    if (/(^|\.)supabase\.(co|in|com)$/.test(host)) return refuse('browser request to Supabase');
    if (host === FONT_HOST && request.resourceType() === 'stylesheet') return route.abort();
    if (host !== APP_HOST) return refuse('request to another host');
    const response = await route.fetch({ maxRedirects: 0 }).catch(() => null);
    if (!response) return route.abort().catch(() => undefined); // the page was closed meanwhile
    if (REDIRECTS.includes(response.status())) return refuse('redirect');
    return route.fulfill({ response }).catch(() => undefined);
  });
  return blocked;
}

/** Waits until reports already sent by the open pages have arrived. */
async function settle(context: BrowserContext) {
  for (const page of context.pages()) await page.evaluate(() => 0).catch(() => undefined);
}

/**
 * Every test runs in a locked browser and fails unless exactly `expectedBlock` was blocked: nothing, by default.
 * Only the tests of the lock itself set it.
 */
const test = base.extend<{ expectedBlock: string; watch: void }>({
  expectedBlock: ['', { option: true }],
  watch: [
    async ({ context, expectedBlock }, use) => {
      const blocked = await lockBrowser(context);
      await use();
      await settle(context);
      expect(blocked.join(', '), 'what the browser lock blocked').toBe(expectedBlock);
    },
    { auto: true },
  ],
});

test.describe('live: Discover (read-only)', () => {
  test('shows only demo data, labelled as such, without script errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.name));
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await waitForApp(page);
    await expect(page.getByText('Demo data: fictional restaurants')).toHaveCount(1);
    const count = await restaurantCards(page).count();
    expect(count).toBeGreaterThan(0);
    await expect(resultCount(page)).toHaveText(`${count} ${count === 1 ? 'place' : 'places'}`);
    await expect(restaurantCards(page).getByText('Demo', { exact: true })).toHaveCount(count);
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('a card without reviews says so and never shows a zero rating', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    for (const card of await restaurantCards(page).all()) {
      await expect(card).toContainText(/No ratings yet|[1-9]\d* reviews?/);
      await expect(card).not.toContainText(/\b0\.0\b/);
    }
  });

  test('list and map show the same places', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const count = await restaurantCards(page).count();
    await page.getByRole('button', { name: 'Map view', exact: true }).click();
    await expect(page.locator('[data-pin]')).toHaveCount(count);
  });

  test('HTML and RSC payload hold no seed columns, backend address or key', async ({ request }) => {
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    for (const url of ['/', '/search?type=dishes']) {
      for (const headers of [undefined, { RSC: '1' }]) {
        const response = await request.get(url, { headers, maxRedirects: 0 });
        expect(response.status()).toBe(200);
        const body = await response.text();
        // Booleans, so a failure never prints the page or the key.
        expect(/_seed\b/.test(body), 'seed column').toBe(false);
        expect(/supabase\.co/.test(body), 'backend address').toBe(false);
        expect(Boolean(key) && body.includes(key as string), 'anon key').toBe(false);
      }
    }
  });
});

test.describe('live: Search (read-only)', () => {
  test('finds a listed restaurant by name through the URL', async ({ page }) => {
    await page.goto('/search');
    await waitForApp(page);
    const name = (await restaurantNames(page).first().innerText()).trim();
    await page.goto(`/search?q=${encodeURIComponent(name)}`);
    await waitForApp(page);
    await expect(restaurantNames(page).filter({ hasText: name })).not.toHaveCount(0);
  });

  test('dishes are labelled as demo and their slug links open', async ({ page }) => {
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await openDishes(page);
    const count = await dishCards(page).count();
    expect(count).toBeGreaterThan(0);
    await expect(dishCards(page).getByText('Demo', { exact: true })).toHaveCount(count);
    const href = await dishNames(page).first().getAttribute('href');
    expect(href).toMatch(/^\/dish\/[a-z0-9-]+$/);
    expect((await page.goto(href as string))?.status()).toBe(200);
  });
});

// What Development should hold, read from the seed file itself, so that no expected value is typed twice.
interface SeedRatings { rating_seed: number; review_count_seed: number; follower_count_seed?: number }
interface SeedHours { restaurant_id: string; weekday: number; opens: string | null; closes: string | null; is_closed: boolean }
interface SeedRestaurant extends SeedRatings {
  id: string; slug: string; name: string; tagline: string; description: string; cuisine: string; address_line: string; price_level: 1 | 2 | 3 | 4; tags: string[];
}
interface SeedDish extends SeedRatings {
  id: string; restaurant_id: string; slug: string; name: string; description: string; menu_category: string; price: number; tags: string[]; is_available: boolean; position: number;
}
interface Seed { city: { name: string }; cuisines: { slug: string; name: string }[]; restaurants: SeedRestaurant[]; hours: SeedHours[]; dishes: SeedDish[] }

function readSeed(): Seed {
  const json = /\$json\$([\s\S]*?)\$json\$/.exec(fs.readFileSync('supabase/seed/step3_demo_seed.sql', 'utf8'))?.[1];
  if (!json) throw new Error('The demo seed file holds no $json$ block.');
  return JSON.parse(json) as Seed;
}

const SEED = readSeed();
const PANNA_COTTA = 'demo-tide-and-timber-sea-buckthorn-panna-cotta';
const NO_MATCH = 'zzz-nothing-matches';
/** Monday first, as the page lists them. */
const WEEK = [['Monday', 1], ['Tuesday', 2], ['Wednesday', 3], ['Thursday', 4], ['Friday', 5], ['Saturday', 6], ['Sunday', 0]] as const;
const menuOf = (r: SeedRestaurant) => SEED.dishes.filter((d) => d.restaurant_id === r.id).sort((a, b) => a.position - b.position);
const sorted = (names: string[]) => [...names].sort();

const main = (page: Page) => page.getByRole('main');
const summary = (page: Page) => main(page).locator('section').first();
/** The large photo is the first box in the first section of a detail page. */
const hero = (page: Page) => summary(page).locator('> div').first();
/** A labelled value in the summary box, e.g. "Price€€€" (the label and its value are siblings). */
const stat = (page: Page, label: string) => summary(page).getByText(label, { exact: true }).locator('..');

/** The numbers of `items` that exist only in the seed columns. No page may show one of them. */
const seedNumbers = (items: SeedRatings[]) =>
  new Set(items.flatMap((i) => [i.rating_seed, i.review_count_seed, i.follower_count_seed]).filter((n): n is number => n !== undefined));

/** Opens a detail page and fails on any script error in it. */
async function openPage(page: Page, url: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(/React error #\d+/.exec(e.message)?.[0] ?? e.name));
  expect((await page.goto(url))?.status()).toBe(200);
  await waitForApp(page);
  return errors;
}

/** Visible page: no stars, no "0.0" and none of the seed numbers standing on its own. Prices and times never match. */
async function expectUnrated(page: Page, items: SeedRatings[]) {
  await expect(page.locator('[aria-label^="Rated"]')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/(?<![\d.,:€])0\.0(?![\d.,:])/);
  const shown = [...text.matchAll(/(?<![\w.,:€])\d+(?:\.\d+)?(?![\w.,:])/g)].map((m) => Number(m[0]));
  expect(shown.filter((n) => seedNumbers(items).has(n)), 'seed numbers on the page').toEqual([]);
}

/**
 * HTML and RSC payload: no seed column, and no seed number under any key but `price` (a price may equal a rating).
 * Every rating and count must be 0, because Development has no reviews and no followers.
 */
async function expectNoSeedValues(request: APIRequestContext, url: string, items: SeedRatings[]) {
  for (const [kind, headers] of [['HTML', undefined], ['RSC', { RSC: '1' }]] as const) {
    const response = await request.get(url, { headers, maxRedirects: 0 });
    expect(response.status(), kind).toBe(200);
    const body = await response.text();
    expect(/_seed\b/i.test(body), `${kind}: seed column`).toBe(false);
    expect(/Rated \d/.test(body), `${kind}: stars`).toBe(false);
    // "key":number, also with the quotes escaped, as they are inside the HTML.
    const values = [...body.matchAll(/"(\w+)\\?"\s*:\s*"?(-?\d+(?:\.\d+)?)(?![\d.:\w-])/g)].map((m) => ({ key: m[1], value: Number(m[2]) }));
    const ratings = values.filter((v) => /rating|reviewCount|followerCount/i.test(v.key));
    // Control: the scan does see the numbers the page works with.
    expect(ratings.some((v) => v.key === 'rating') && ratings.some((v) => v.key === 'reviewCount'), `${kind}: ratings found`).toBe(true);
    expect(ratings.filter((v) => v.value !== 0), `${kind}: ratings and counts`).toEqual([]);
    expect(values.filter((v) => v.key !== 'price' && seedNumbers(items).has(v.value)), `${kind}: seed numbers`).toEqual([]);
  }
}

test.describe('live: the lists match the demo seed (read-only)', () => {
  test('the seed file holds what this suite expects: 6 restaurants, 24 dishes, 42 opening-hours rows', () => {
    expect([SEED.restaurants.length, SEED.dishes.length, SEED.hours.length]).toEqual([6, 24, 42]);
    expect(SEED.dishes.filter((d) => !d.is_available).map((d) => d.slug)).toEqual([PANNA_COTTA]);
  });

  test('Discover lists exactly the seeded restaurants, all unrated', async ({ page, request }) => {
    await page.goto('/');
    await waitForApp(page);
    await expect(resultCount(page)).toHaveText('6 places');
    expect(sorted(await restaurantNames(page).allInnerTexts())).toEqual(sorted(SEED.restaurants.map((r) => r.name)));
    await expect(restaurantCards(page).getByText('No ratings yet', { exact: true })).toHaveCount(6);
    await expectUnrated(page, SEED.restaurants);
    await expectNoSeedValues(request, '/', [...SEED.restaurants, ...SEED.dishes]);
  });

  test('Search finds each restaurant by its name', async ({ page }) => {
    for (const { name } of SEED.restaurants) {
      await page.goto(`/search?q=${encodeURIComponent(name)}`);
      await waitForApp(page);
      await expect(page.locator('input[type="search"]')).toHaveValue(name);
      await expect(restaurantNames(page), name).toHaveText([name]);
    }
  });

  test('Search lists exactly the seeded dishes, all unrated', async ({ page, request }) => {
    await page.goto('/search?type=dishes');
    await waitForApp(page);
    await expect(resultCount(page)).toHaveText('24 dishes');
    expect(sorted(await dishNames(page).allInnerTexts())).toEqual(sorted(SEED.dishes.map((d) => d.name)));
    await expect(dishCards(page).getByText('No ratings yet', { exact: true })).toHaveCount(24);
    await expectUnrated(page, SEED.dishes);
    await expectNoSeedValues(request, '/search?type=dishes', [...SEED.restaurants, ...SEED.dishes]);
  });

  test('Search finds one dish by its name and marks it unavailable', async ({ page }) => {
    const dish = SEED.dishes.find((d) => d.slug === PANNA_COTTA)!;
    await page.goto(`/search?type=dishes&q=${encodeURIComponent(dish.name)}`);
    await waitForApp(page);
    await expect(dishNames(page)).toHaveText([dish.name]);
    await expect(dishCards(page).getByText('Unavailable', { exact: true })).toHaveCount(1);
  });

  test('a search without a match shows an empty state, not an error, and clearing it brings the list back', async ({ page }) => {
    await page.goto(`/search?q=${NO_MATCH}`);
    await waitForApp(page);
    await expect(page.getByText('No restaurants found', { exact: true })).toBeVisible();
    await expect(restaurantCards(page)).toHaveCount(0);
    await openDishes(page);
    await expect(page.getByText('No dishes match', { exact: true })).toBeVisible();
    await expect(dishCards(page)).toHaveCount(0);
    await page.locator('input[type="search"]').fill('');
    await expect(dishCards(page)).toHaveCount(SEED.dishes.length);
  });
});

test.describe('live: restaurant pages match the demo seed (read-only)', () => {
  for (const restaurant of SEED.restaurants) {
    test(restaurant.name, async ({ page, request }) => {
      const url = `/restaurant/${restaurant.slug}`;
      const menu = menuOf(restaurant);
      const errors = await openPage(page, url);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(restaurant.name);
      const cuisine = SEED.cuisines.find((c) => c.slug === restaurant.cuisine)!.name;
      await expect(summary(page).getByText(`${cuisine} · ${SEED.city.name}`, { exact: true })).toBeVisible();
      for (const text of [restaurant.tagline, restaurant.description, restaurant.address_line, ...restaurant.tags]) {
        await expect(main(page).getByText(text, { exact: true }).first()).toBeVisible();
      }
      await expect(hero(page).getByText('Demo', { exact: true })).toBeVisible();
      await expect(stat(page, 'Price')).toHaveText(`Price${priceLabel(restaurant.price_level)}`);
      await expect(stat(page, 'Rating')).toHaveText('RatingNo ratings yet');
      await expect(stat(page, 'Reviews')).toHaveText('Reviews0');

      // A missing row and a closed day both read "Closed", so this proves the open days only (docs/STEP4C.md, section 5).
      const hours = main(page).locator('aside').filter({ hasText: 'Opening hours' }).locator('li');
      await expect(hours).toHaveText(WEEK.map(([day, weekday]) => {
        const row = SEED.hours.find((h) => h.restaurant_id === restaurant.id && h.weekday === weekday);
        return day + formatHours(row?.opens && row.closes ? [row.opens, row.closes] : null);
      }));

      // The menu, in the seeded order: name, price, link and labels of every dish.
      await expect(page.getByRole('tab', { name: `Menu · ${menu.length}`, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(dishNames(page)).toHaveText(menu.map((d) => d.name));
      for (const [i, dish] of menu.entries()) {
        const card = dishCards(page).nth(i);
        await expect(dishNames(page).nth(i)).toHaveAttribute('href', `/dish/${dish.slug}`);
        await expect(card.getByText(formatPrice(dish.price), { exact: true })).toBeVisible();
        await expect(card.getByText('No ratings yet', { exact: true })).toBeVisible();
        await expect(card.getByText('Demo', { exact: true })).toBeVisible();
        await expect(card.getByText('Unavailable', { exact: true })).toHaveCount(dish.is_available ? 0 : 1);
      }
      await expectUnrated(page, [restaurant, ...menu]);

      await page.getByRole('tab', { name: 'Reviews · 0', exact: true }).click();
      const card = main(page).locator('aside', { hasText: 'Restaurant rating' });
      await expect(card.getByText('No ratings yet', { exact: true })).toBeVisible();
      await expect(card).toContainText('0 reviews on RESTO');
      await expect(main(page).getByText('No reviews yet', { exact: true })).toBeVisible();
      await expectUnrated(page, [restaurant, ...menu]);

      await expectNoHorizontalOverflow(page);
      await expectNoSeedValues(request, url, [restaurant, ...menu]);
      expect(errors, 'script errors').toEqual([]);
    });
  }
});

test.describe('live: dish pages match the demo seed (read-only)', () => {
  for (const dish of SEED.dishes) {
    test(`${dish.name}${dish.is_available ? '' : ' (unavailable)'}`, async ({ page, request }) => {
      const url = `/dish/${dish.slug}`;
      const restaurant = SEED.restaurants.find((r) => r.id === dish.restaurant_id)!;
      const errors = await openPage(page, url);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(dish.name);
      await expect(summary(page).getByText(dish.description, { exact: true })).toBeVisible();
      for (const tag of dish.tags) await expect(summary(page).getByText(tag, { exact: true })).toBeVisible();
      await expect(summary(page).getByRole('link', { name: `${restaurant.name} · ${dish.menu_category}`, exact: true })).toHaveAttribute('href', `/restaurant/${restaurant.slug}`);
      await expect(hero(page).getByText('Demo', { exact: true })).toBeVisible();
      await expect(hero(page).getByText('Unavailable', { exact: true })).toHaveCount(dish.is_available ? 0 : 1);
      await expect(stat(page, 'Price')).toHaveText(`Price${formatPrice(dish.price)}`);
      await expect(stat(page, 'Rating')).toHaveText('RatingNo ratings yet');
      await expect(stat(page, 'Reviews')).toHaveText('Reviews0');
      await expect(main(page).getByText('No dish reviews yet.', { exact: true })).toBeVisible();

      const items = [restaurant, ...menuOf(restaurant)]; // the page also shows other dishes from the same menu
      await expectUnrated(page, items);
      await expectNoHorizontalOverflow(page);
      await expectNoSeedValues(request, url, items);
      expect(errors, 'script errors').toEqual([]);
    });
  }
});

test.describe('live: unknown addresses (read-only)', () => {
  for (const [name, url] of [
    ['restaurant', '/restaurant/demo-does-not-exist'],
    ['dish by name', '/dish/demo-does-not-exist'],
    ['dish by id', '/dish/00000000-0000-4000-8000-000000000000'],
  ] as const) {
    test(`an unknown ${name} is a 404 page, not an error`, async ({ page }) => {
      expect((await page.goto(url))?.status()).toBe(404);
      await waitForApp(page);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('This table is empty.');
      await expect(main(page).getByRole('link', { name: 'Back to Discover' })).toBeVisible();
      await expect(main(page).getByText('Demo', { exact: true })).toHaveCount(0);
    });
  }
});

// The lock itself, against throwaway servers on this machine. No Supabase project is involved: "lock-test" cannot be a ref.
const SUPABASE_LOOKALIKE = 'lock-test.supabase.co';

/** `front` serves a page and redirects; `other` stands for the outside and records what reaches it. */
async function localServers() {
  const reached: string[] = [];
  const other = http.createServer((req, res) => { reached.push(`${req.method} ${req.url}`); res.setHeader('access-control-allow-origin', '*').end('reached'); });
  other.on('upgrade', (req, socket) => { reached.push(`WebSocket ${req.url}`); socket.destroy(); });
  const listen = (server: http.Server) => new Promise<number>((done) => server.listen(0, APP_HOST, () => done((server.address() as AddressInfo).port)));
  const otherPort = await listen(other);
  const stun = dgram.createSocket('udp4');
  stun.on('message', () => reached.push('UDP'));
  const stunPort = await new Promise<number>((done) => stun.bind(0, APP_HOST, () => done(stun.address().port)));
  const front = http.createServer((req, res) => {
    if (req.url === '/to-unknown') res.writeHead(302, { location: `http://${APP_HOST}:${otherPort}/redirected` });
    else if (req.url === '/to-supabase') res.writeHead(307, { location: `https://${SUPABASE_LOOKALIKE}/rest/v1/cities` });
    else if (req.url === '/chain') res.writeHead(301, { location: '/to-unknown' });
    else if (req.url === '/sw.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(sendAll(`${APP_HOST}:${otherPort}`));
    else res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<title>front</title><body></body>');
  });
  const url = `http://${APP_HOST}:${await listen(front)}`;
  const close = () => { stun.close(); for (const server of [front, other]) { server.closeAllConnections(); server.close(); } };
  return { url, otherPort, stunPort, reached, close };
}

/** Code for a page or worker: a GET, a POST and a WebSocket to `host`. */
const sendAll = (host: string) =>
  `fetch('http://${host}/get').catch(() => {}); fetch('http://${host}/post', { method: 'POST', body: 'x' }).catch(() => {}); try { new WebSocket('ws://${host}/ws'); } catch {}`;
const blobUrl = (code: string) => `URL.createObjectURL(new Blob([${JSON.stringify(code)}]))`;
const ALL = ['GET /get', 'POST /post', 'WebSocket /ws'];

type Ports = { otherPort: number; stunPort: number };
/** Each way out: the code, what arrives at the outside without the lock, and exactly what the lock must report. */
const ATTEMPTS: { name: string; code: (p: Ports) => string; arrives: string[]; reported: string }[] = [
  { name: 'WebSocket', code: (p) => `new WebSocket('ws://127.0.0.1:${p.otherPort}/ws')`, arrives: ['WebSocket /ws'], reported: 'WebSocket' },
  { name: 'POST', code: (p) => `fetch('http://127.0.0.1:${p.otherPort}/post', { method: 'POST', body: 'x' }).catch(() => {})`, arrives: ['POST /post'], reported: 'POST request' },
  { name: 'redirect', code: () => `fetch('/to-unknown').catch(() => {})`, arrives: ['GET /redirected'], reported: 'redirect' },
  { name: 'Worker', code: (p) => `new Worker(${blobUrl(sendAll(`127.0.0.1:${p.otherPort}`))})`, arrives: ALL, reported: 'Worker' },
  { name: 'nested Worker', code: (p) => `new Worker(${blobUrl(`new Worker(${blobUrl(sendAll(`127.0.0.1:${p.otherPort}`))})`)})`, arrives: ALL, reported: 'Worker' },
  { name: 'SharedWorker', code: (p) => `new SharedWorker(${blobUrl(sendAll(`127.0.0.1:${p.otherPort}`))})`, arrives: ALL, reported: 'SharedWorker' },
  {
    name: 'Worker from a fresh iframe',
    code: (p) => `const f = document.createElement('iframe'); document.body.append(f); new f.contentWindow.Worker(${blobUrl(sendAll(`127.0.0.1:${p.otherPort}`))})`,
    arrives: ALL,
    reported: 'Worker',
  },
  { name: 'service worker', code: () => `navigator.serviceWorker.register('/sw.js').catch(() => {})`, arrives: ALL, reported: 'ServiceWorker' },
  {
    name: 'service worker through the prototype',
    code: () => `ServiceWorkerContainer.prototype.register.call(navigator.serviceWorker, '/sw.js').catch(() => {})`,
    arrives: ALL,
    reported: 'ServiceWorker',
  },
  {
    name: 'WebRTC',
    code: (p) => `const c = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${p.stunPort}' }] }); c.createDataChannel('x'); c.createOffer().then((o) => c.setLocalDescription(o))`,
    arrives: ['UDP'],
    reported: 'RTCPeerConnection',
  },
];

/** Runs the code in the page. A refused constructor throws; the test checks what was reported, not the exception. */
const attempt = (page: Page, code: string) => page.evaluate((c) => { try { new Function(c)(); } catch { /* reported by the lock */ } }, code);
const GRACE_MS = 1_000;

base.describe('live: the browser lock', () => {
  for (const { name, code, arrives, reported } of ATTEMPTS) {
    base(`${name}: arrives without the lock, blocked with it for exactly that reason`, async ({ playwright, launchOptions }) => {
      const servers = await localServers();
      // WebRTC skips loopback and is switched off in this suite; both are undone here so that the control can work.
      const args = [...(launchOptions.args ?? []).filter((a) => !a.includes('webrtc')), '--allow-loopback-in-peer-connection'];
      const browser = await playwright.chromium.launch({ ...launchOptions, args });
      try {
        const run = async (lock: boolean) => {
          servers.reached.length = 0;
          // Playwright's own service worker block is off, so that only this lock is tested.
          const context = await browser.newContext({ serviceWorkers: 'allow' });
          const blocked = lock ? await lockBrowser(context) : [];
          const page = await context.newPage();
          await page.goto(servers.url);
          await attempt(page, code(servers));
          return { context, blocked };
        };
        const open = await run(false);
        await expect.poll(() => [...new Set(servers.reached)].sort(), { message: 'control' }).toEqual(arrives);
        await open.context.close();

        const locked = await run(true);
        await expect.poll(() => locked.blocked).toEqual([reported]);
        await new Promise((done) => setTimeout(done, GRACE_MS)); // longer than the control needed
        expect(servers.reached).toEqual([]);
        expect(locked.blocked).toEqual([reported]);
        await locked.context.close();
      } finally {
        await browser.close();
        servers.close();
      }
    });
  }

  base('redirects to Supabase or an unknown host are blocked, for pages and for scripts', async ({ browser }) => {
    const servers = await localServers();
    try {
      const open = await browser.newContext();
      await (await open.newPage()).goto(`${servers.url}/chain`);
      expect(servers.reached).toContain('GET /redirected'); // control: the chain really ends at the unknown host
      await open.close();
      servers.reached.length = 0;

      const locked = await browser.newContext();
      const blocked = await lockBrowser(locked);
      const targets = ['/to-unknown', '/to-supabase', '/chain'];
      for (const target of targets) await expect((await locked.newPage()).goto(servers.url + target), target).rejects.toThrow(/ERR_FAILED/);
      const page = await locked.newPage();
      await page.goto(servers.url);
      for (const target of targets) expect(await page.evaluate((u) => fetch(u).then(() => 'loaded', () => 'blocked'), target), target).toBe('blocked');
      expect(blocked).toEqual(Array(6).fill('redirect'));
      expect(servers.reached).toEqual([]);
      await locked.close();
    } finally {
      servers.close();
    }
  });

  // The browser switches alone, without lockBrowser. "localhost" is a real way to the server that is not 127.0.0.1, so
  // nothing outside this machine is needed to prove the rule.
  for (const from of ['page', 'Worker', 'SharedWorker']) {
    base(`the browser itself reaches 127.0.0.1 only (${from})`, async ({ browser }) => {
      const servers = await localServers();
      try {
        expect(await (await fetch(`http://localhost:${servers.otherPort}/get`)).text()).toBe('reached'); // control
        servers.reached.length = 0;
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.goto(servers.url);
        const code = `${sendAll(`localhost:${servers.otherPort}`)}; ${sendAll(`127.0.0.1:${servers.otherPort}`).replaceAll('/get', '/allowed-get').replaceAll('/post', '/allowed-post').replaceAll('/ws', '/allowed-ws')}`;
        await attempt(page, from === 'page' ? code : `new ${from}(${blobUrl(code)})`);
        await expect.poll(() => servers.reached.length).toBe(3);
        await new Promise((done) => setTimeout(done, GRACE_MS));
        expect([...servers.reached].sort()).toEqual(['GET /allowed-get', 'POST /allowed-post', 'WebSocket /allowed-ws']);
        await context.close();
      } finally {
        servers.close();
      }
    });
  }

  base('the browser runs with the WebRTC switch: no UDP even without lockBrowser', async ({ playwright, launchOptions }) => {
    expect((launchOptions.args ?? []).filter((a) => a.includes('webrtc'))).not.toEqual([]);
    const servers = await localServers();
    const browser = await playwright.chromium.launch({ ...launchOptions, args: [...(launchOptions.args ?? []), '--allow-loopback-in-peer-connection'] });
    try {
      const page = await browser.newPage();
      await page.goto(servers.url);
      await attempt(page, ATTEMPTS.find((a) => a.name === 'WebRTC')!.code(servers)); // its control is the WebRTC test above
      await new Promise((done) => setTimeout(done, GRACE_MS));
      expect(servers.reached).toEqual([]);
    } finally {
      await browser.close();
      servers.close();
    }
  });
});

// The same fixture that guards the Discover and Search tests, on the real app. Each test passes only if the fixture
// recorded exactly the named block; any other error, or no block at all, fails it. With the default (nothing expected)
// the same record fails the test.
test.describe('live: the fixture notices a blocked attempt', () => {
  const cases: [string, string, string][] = [
    ['WebSocket', `new WebSocket('ws://127.0.0.1:9/')`, 'WebSocket'],
    ['write', `fetch('/', { method: 'POST' }).catch(() => {})`, 'POST request'],
    ['Supabase', `fetch('https://${SUPABASE_LOOKALIKE}/rest/v1/cities').catch(() => {})`, 'browser request to Supabase'],
    ['another host', `fetch('http://localhost:9/').catch(() => {})`, 'request to another host'],
    ['font host, other than the stylesheet', `fetch('https://${FONT_HOST}/css2').catch(() => {})`, 'request to another host'],
    ['Worker', `new Worker(${blobUrl('')})`, 'Worker'],
    ['SharedWorker', `new SharedWorker(${blobUrl('')})`, 'SharedWorker'],
    ['service worker', `navigator.serviceWorker.register('/sw.js').catch(() => {})`, 'ServiceWorker'],
    ['WebRTC', 'new RTCPeerConnection()', 'RTCPeerConnection'],
    ['two at once', `try { new Worker('/x') } catch {} new RTCPeerConnection()`, 'Worker, RTCPeerConnection'],
  ];
  for (const [name, code, reason] of cases) {
    test.describe(name, () => {
      test.use({ expectedBlock: reason });
      test('is reported with its exact reason', async ({ page }) => {
        await page.goto('/icon.svg');
        await attempt(page, code);
        await page.waitForTimeout(250); // requests are reported asynchronously
      });
    });
  }
});

test.describe('live: Google Fonts', () => {
  test('the stylesheet is blocked, the page still loads and its text uses fallback fonts', async ({ page }) => {
    const outcomes: string[] = [];
    const google = (url: string) => /(^|\.)(googleapis|gstatic)\.com$/.test(new URL(url).hostname);
    page.on('requestfailed', (r) => { if (google(r.url())) outcomes.push(`${r.resourceType()} ${r.failure()?.errorText}`); });
    page.on('response', (r) => { if (google(r.url())) outcomes.push('answered'); });

    expect((await page.goto('/'))?.status()).toBe(200);
    await waitForApp(page);
    await expect(restaurantCards(page).first()).toBeVisible();
    expect(outcomes).toEqual(['stylesheet net::ERR_FAILED']);

    // What the browser really drew the text with, not what the CSS asks for.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    for (const webFont of ['Playfair Display', 'DM Sans']) {
      // The first visible text for which the design still asks for this web font (the headings differ per screen size).
      const found = await page.evaluate((font) => {
        const element = [...document.querySelectorAll('body *')].find((e) =>
          [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
          && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
          && getComputedStyle(e).fontFamily.replaceAll('"', '').startsWith(font));
        element?.setAttribute('data-font-check', font);
        return Boolean(element);
      }, webFont);
      expect(found, webFont).toBe(true);
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-font-check="${webFont}"]` });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      expect(fonts.reduce((sum, f) => sum + f.glyphCount, 0), `${webFont}: drawn`).toBeGreaterThan(0);
      expect(fonts.filter((f) => f.isCustomFont), `${webFont}: downloaded`).toEqual([]);
    }
    expect(await page.evaluate(() => [...document.fonts].map((f) => f.family))).toEqual([]);
  });
});
