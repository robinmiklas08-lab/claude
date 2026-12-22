import type { BrowserContext, Page } from '@playwright/test';
import { STUB_AUTH } from './config.mjs';
import { authTest as test, expect } from './fixtures';
import { expectNoHorizontalOverflow, shot, waitForApp } from './helpers';

// The visitor's own profile (Step 5B-2D) against the local stand-in. Nothing here reaches a real project.
const [ANNA, BEN] = STUB_AUTH.accounts;
const GUEST_NOTE = 'Sign in under Settings to set up a profile.';
const CANNOT_LOAD = 'We can’t load your profile right now';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const form = (page: Page) => page.getByRole('region', { name: /^(Set up your profile|Edit profile)$/ });
const field = (page: Page, name: string) => form(page).getByLabel(name, { exact: true });
const save = (page: Page) => form(page).getByRole('button', { name: /Create profile|Save changes|Saving/ });
const edit = (page: Page) => page.getByRole('button', { name: 'Edit profile' });
const open = async (page: Page, url = '/profile') => {
  await page.goto(url);
  await waitForApp(page);
};
const session = async (context: BrowserContext) => (await context.cookies()).filter((c) => /auth-token/.test(c.name));

test.describe('setting up', () => {
  test('after signing in: name, username, city and bio; it survives a reload', async ({ page, auth }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, '/sign-in');
    await page.getByLabel('Email address').fill(ANNA);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByLabel('Code from the email').fill(STUB_AUTH.code);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(title(page)).toHaveText('Set up your profile');
    await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible(); // the rest of the page is there
    await expect(field(page, 'Name')).toHaveValue(''); // nothing is suggested from the address or from Google
    await expect(field(page, 'Username')).toHaveValue('');
    await expectNoHorizontalOverflow(page);
    await shot(page, 'profile-setup', testInfo);

    await field(page, 'Name').fill('  Anna Kask ');
    await field(page, 'Username').fill('Anna.Kask');
    await field(page, 'City (optional)').selectOption('tallinn-demo');
    await field(page, 'Bio (optional)').fill('Line one\nLine two');
    await save(page).click();
    for (let i = 0; i < 2; i++) {
      await expect(title(page)).toHaveText('Anna Kask');
      await expect(page.getByRole('main')).toContainText('@anna.kask · Tallinn (demo)');
      await expect(page.getByText('Line one')).toHaveText('Line one\nLine two', { useInnerText: true });
      await expect(edit(page)).toBeEnabled();
      if (i === 0) await open(page);
    }
    await expectNoHorizontalOverflow(page);
    await shot(page, 'profile-own', testInfo);
    expect(await auth.profile(ANNA)).toMatchObject({ writes: 1, profile: { handle: 'anna.kask', bio: 'Line one\nLine two' } });
    expect(errors).toEqual([]);
  });

  test('mistakes are shown at their field, the text stays, and nothing is stored', async ({ page, context, auth }, testInfo) => {
    await auth.profile(BEN, { handle: 'ben' });
    await auth.giveSession(context, 3600);
    await open(page);
    await field(page, 'Bio (optional)').fill('My text');
    await save(page).click();
    await expect(field(page, 'Name')).toHaveAttribute('aria-invalid', 'true');
    await expect(form(page)).toContainText('Enter your name.');
    await expect(form(page)).toContainText('Use 3 to 30 characters.');
    await field(page, 'Name').fill('Anna');
    for (const [handle, message] of [['a--b', 'Use only a–z'], ['BEN', 'That username is taken.'], ['ad.min', 'That username isn’t available.']]) {
      await field(page, 'Username').fill(handle);
      await save(page).click();
      await expect(form(page)).toContainText(message);
      await expect(field(page, 'Username')).toHaveValue(handle);
      await expect(field(page, 'Username')).toHaveAccessibleDescription(new RegExp(message));
    }
    await expect(field(page, 'Bio (optional)')).toHaveValue('My text');
    await expect(field(page, 'Name')).toHaveAttribute('aria-invalid', 'false');
    await expectNoHorizontalOverflow(page);
    await shot(page, 'profile-setup-error', testInfo);
    expect((await auth.profile(ANNA)).writes).toBe(0);
    await field(page, 'Username').fill('anna');
    await save(page).click();
    await expect(title(page)).toHaveText('Anna');
  });

  test('a double click creates one profile, and the button says that it is saving', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600);
    await open(page);
    await field(page, 'Name').fill('Anna');
    await field(page, 'Username').fill('anna');
    await auth.profileRule({ mode: 'late', ms: 1500, method: 'POST' });
    await save(page).dblclick();
    await expect(save(page)).toHaveText('Saving…');
    await expect(save(page)).toBeDisabled();
    await expect(title(page)).toHaveText('Anna');
    expect((await auth.profile(ANNA)).writes).toBe(1);
  });

  test('two tabs: the second one gets the profile of the first', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600);
    const other = await context.newPage();
    for (const [tab, name] of [[page, 'first'], [other, 'second']] as const) {
      await open(tab);
      await field(tab, 'Name').fill(name);
      await field(tab, 'Username').fill(name);
    }
    await save(page).click();
    await expect(title(page)).toHaveText('first');
    await save(other).click();
    await expect(title(other)).toHaveText('first');
    await expect(other.getByText('Your profile was already set up')).toBeVisible();
    expect(await auth.profile(ANNA)).toMatchObject({ writes: 1, profile: { handle: 'first' } });
  });
});

test('leaving the page and coming back shows what was saved, not the form', async ({ page, context, auth }) => {
  await auth.giveSession(context, 3600);
  await open(page);
  await field(page, 'Name').fill('Anna');
  await field(page, 'Username').fill('anna');
  await save(page).click();
  await expect(title(page)).toHaveText('Anna');
  for (const name of ['Anna', 'Anna K']) {
    await page.getByRole('link', { name: 'Rewards' }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/rewards$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(title(page)).toHaveText(name);
    await expect(form(page)).toHaveCount(0);
    if (name === 'Anna K') break;
    await edit(page).click();
    await field(page, 'Name').fill('Anna K');
    await save(page).click();
    await expect(title(page)).toHaveText('Anna K');
  }
});

test.describe('changing', () => {
  test.beforeEach(async ({ context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna', name: 'Anna', bio: 'Old bio', city: 'parnu-demo', hue: 200 });
    await auth.giveSession(context, 3600);
  });

  test('everything but the username; cancelling changes nothing', async ({ page, auth }, testInfo) => {
    await open(page);
    await edit(page).click();
    await expect(field(page, 'Name')).toBeFocused();
    await expect(field(page, 'Username')).toHaveCount(0);
    await expect(form(page)).toContainText('Your username can’t be changed.');
    await shot(page, 'profile-edit', testInfo);
    await field(page, 'Name').fill('Nobody');
    await form(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(title(page)).toHaveText('Anna');
    await expect(edit(page)).toBeFocused();

    await edit(page).click();
    await expect(field(page, 'Name')).toHaveValue('Anna');
    await field(page, 'Name').fill('Anna K');
    await field(page, 'City (optional)').selectOption('');
    await field(page, 'Bio (optional)').fill('');
    await save(page).click();
    await expect(title(page)).toHaveText('Anna K');
    await expect(page.getByRole('main')).not.toContainText(/Old bio|Pärnu \(demo\) ·|· Pärnu/);
    expect(await auth.profile(ANNA)).toMatchObject({ writes: 1, profile: { handle: 'anna', bio: null, city_id: null, hue: 200 } });
    await edit(page).click(); // a second change starts from the first
    await expect(field(page, 'Name')).toHaveValue('Anna K');
  });

  test('a city that is no longer listed is kept', async ({ page, auth }) => {
    const { profile } = await auth.profile(ANNA, { handle: 'anna', city: 'closed-city' });
    await open(page);
    await edit(page).click();
    await expect(field(page, 'City (optional)').locator('option:checked')).toHaveText('Current city (no longer listed)');
    await field(page, 'Bio (optional)').fill('New');
    await save(page).click();
    await expect(page.getByText('New', { exact: true })).toBeVisible();
    expect((await auth.profile(ANNA)).profile).toMatchObject({ bio: 'New', city_id: profile!.city_id });
  });

  test('long and unusual names fit the screen', async ({ page, auth }) => {
    await auth.profile(ANNA, { handle: 'a'.repeat(30), name: '😀'.repeat(25) + 'W'.repeat(25), bio: 'W'.repeat(300) });
    await open(page);
    await expectNoHorizontalOverflow(page);
    expect(await page.locator('main span[aria-hidden]').first().textContent()).toBe('😀'); // a whole character, not half of one
    await edit(page).click();
    await expectNoHorizontalOverflow(page);
  });

  for (const [name, rule] of [['fails', { mode: 'status', status: 503 }], ['is refused', { mode: 'status', status: 403 }], ['loses the connection', { mode: 'drop' }], ['takes too long', { mode: 'late', ms: 11_000 }]] as const) {
    test(`saving ${name}: a message, the text stays, and trying again works`, async ({ page, context, auth }) => {
      await open(page);
      await edit(page).click();
      await field(page, 'Bio (optional)').fill('New bio');
      await auth.profileRule({ ...rule, method: 'PATCH' });
      const before = await session(context);
      await save(page).click();
      await expect(form(page).getByRole('alert').filter({ hasText: 'couldn’t save your profile right now' })).toBeVisible({ timeout: 13_000 });
      await expect(field(page, 'Bio (optional)')).toHaveValue('New bio');
      expect(await session(context)).toEqual(before);
      await auth.profileRule({ mode: 'ok' });
      await save(page).click();
      await expect(page.getByText('New bio', { exact: true })).toBeVisible();
      expect((await auth.profile(ANNA)).profile).toMatchObject({ bio: 'New bio' });
    });
  }

  test('no connection to the app: the page and the text stay', async ({ page, context }) => {
    await open(page);
    await edit(page).click();
    await field(page, 'Bio (optional)').fill('New bio');
    await context.setOffline(true);
    await save(page).click();
    await expect(form(page)).toContainText('Check your connection');
    await context.setOffline(false);
    await save(page).click();
    await expect(page.getByText('New bio', { exact: true })).toBeVisible();
  });
});

test.describe('when the session is renewed while saving', () => {
  // The new cookie makes Next.js send the page again with the answer.
  test('a mistake keeps the form and its text, also when the page can no longer load the profile', async ({ page, context, auth }) => {
    await auth.profile(BEN, { handle: 'ben' });
    await auth.giveSession(context, 3600);
    await open(page);
    await field(page, 'Name').fill('Anna');
    await field(page, 'Username').fill('ben');
    await field(page, 'Bio (optional)').fill('My text');
    await auth.giveSession(context, -30);
    await save(page).click();
    await expect(form(page)).toContainText('That username is taken.');
    await expect(field(page, 'Bio (optional)')).toHaveValue('My text');
    await auth.giveSession(context, -30);
    await auth.profileRule({ mode: 'status', status: 503 });
    await save(page).click();
    await expect(form(page)).toContainText('couldn’t save your profile right now');
    await expect(field(page, 'Bio (optional)')).toHaveValue('My text');
    await auth.profileRule({ mode: 'ok' });
    await auth.giveSession(context, -30);
    await field(page, 'Username').fill('anna');
    await save(page).click();
    await expect(title(page)).toHaveText('Anna');
    await expect(edit(page)).toBeEnabled();
  });
});

test.describe('whose profile', () => {
  test('a form opened for one account is never saved to another', async ({ page, context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna', bio: 'Anna’s bio' });
    await auth.profile(BEN, { handle: 'ben', bio: 'Ben’s bio' });
    await auth.giveSession(context, 3600, ANNA);
    await open(page);
    await edit(page).click();
    await field(page, 'Bio (optional)').fill('Written by Anna');
    await context.clearCookies();
    await auth.giveSession(context, 3600, BEN); // another tab signed in as Ben
    await save(page).click();
    await expect(form(page)).toContainText('signed in to a different account, so nothing was saved');
    await expect(field(page, 'Bio (optional)')).toHaveValue('Written by Anna');
    expect((await auth.profile(ANNA)).profile).toMatchObject({ bio: 'Anna’s bio' });
    expect(await auth.profile(BEN)).toMatchObject({ writes: 0, profile: { bio: 'Ben’s bio' } });
    await open(page);
    await expect(title(page)).toHaveText('ben');
    await expect(page.getByRole('main')).not.toContainText(/Anna/);
  });

  test('when the page is sent again for another account, the open form goes and nothing of it stays', async ({ page, context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna' });
    await auth.profile(BEN, { handle: 'ben', bio: 'Ben’s bio' });
    await auth.giveSession(context, 3600, ANNA);
    await open(page);
    await edit(page).click();
    await field(page, 'Bio (optional)').fill('Written by Anna');
    await context.clearCookies();
    await auth.giveSession(context, -30, BEN); // renewed during the save, so the answer brings the page of Ben
    await save(page).click();
    await expect(title(page)).toHaveText('ben');
    await edit(page).click();
    await expect(field(page, 'Name')).toHaveValue('ben');
    await expect(field(page, 'Bio (optional)')).toHaveValue('Ben’s bio');
    expect((await auth.profile(BEN)).writes).toBe(0);
  });

  test('a new profile is not created for another account either', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600, ANNA);
    await open(page);
    await field(page, 'Name').fill('Anna');
    await field(page, 'Username').fill('anna');
    await context.clearCookies();
    await auth.giveSession(context, 3600, BEN);
    await save(page).click();
    await expect(form(page)).toContainText('nothing was saved');
    expect(await auth.profile(BEN)).toEqual({ writes: 0, profile: null });
  });

  test('signed out in another tab: nothing is saved, also with the old cookies back', async ({ page, context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna', bio: 'Old' });
    await auth.giveSession(context, 3600);
    const old = await session(context);
    await open(page);
    await edit(page).click();
    await field(page, 'Bio (optional)').fill('New');
    const other = await context.newPage();
    await open(other, '/profile?tab=settings');
    await other.getByRole('button', { name: 'Sign out' }).click();
    await expect(title(other)).toHaveText('Guest');
    await expect(other.getByRole('main')).not.toContainText('@anna');
    await expect(other.getByText(GUEST_NOTE)).toBeVisible();
    await save(page).click();
    await expect(form(page)).toContainText('You’re signed out');
    await expect(field(page, 'Bio (optional)')).toHaveValue('New');
    await context.addCookies(old); // a late answer to another tab: the ended session is recognised and removed again
    await save(page).click();
    await expect(title(page)).toHaveText('Guest');
    await expect(page.getByRole('main')).not.toContainText('@anna');
    expect((await auth.profile(ANNA)).writes).toBe(0);
  });

  test('a deleted account whose token still works cannot create a profile', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600);
    await auth.profile(ANNA, { account: 'gone' });
    await open(page);
    await field(page, 'Name').fill('Anna');
    await field(page, 'Username').fill('anna');
    await save(page).click();
    await expect(form(page)).toContainText('You’re signed out');
  });

  test('reviews of this browser stay signed "Guest"', async ({ page, context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna', name: 'Anna' });
    await auth.giveSession(context, 3600);
    const review = { id: 'rv-1', authorId: 'u-you', target: { type: 'dish', id: '3c17a000-0000-4000-8000-000000000201' }, rating: 4, text: 'Crisp skin.', createdAt: '2026-12-01', photos: [] };
    await page.goto('/icon.svg');
    await page.evaluate((r) => localStorage.setItem('resto:state:supabase:v1', JSON.stringify({ userReviews: [r] })), review);
    await open(page);
    await expect(title(page)).toHaveText('Anna');
    await expect(page.getByRole('article')).toContainText('Guest');
    await expect(page.getByRole('article')).not.toContainText('Anna');
  });
});

test.describe('when it cannot be loaded', () => {
  for (const [name, rule] of [['the server fails', { mode: 'status', status: 503 }], ['the table is missing', { mode: 'status', status: 404 }], ['the connection is lost', { mode: 'drop' }], ['no answer comes', { mode: 'late', ms: 5000 }]] as const) {
    for (const exists of [true, false]) {
      test(`${name} (${exists ? 'has a profile' : 'has none'}): a note, no form, still signed in`, async ({ page, context, auth }, testInfo) => {
        if (exists) await auth.profile(ANNA, { handle: 'anna', name: 'Anna' });
        await auth.giveSession(context, 3600);
        const before = await session(context);
        await auth.profileRule(rule);
        const started = Date.now();
        await page.goto('/profile?tab=settings', { waitUntil: 'domcontentloaded' });
        expect(Date.now() - started).toBeLessThan(4500);
        await waitForApp(page);
        await expect(page.getByRole('main')).toContainText(CANNOT_LOAD);
        await expect(title(page)).toHaveText('Your profile');
        await expect(form(page)).toHaveCount(0);
        await expect(edit(page)).toBeDisabled();
        await expect(page.getByRole('main')).toContainText(`Signed in as ${ANNA}`);
        expect(await session(context)).toEqual(before);
        if (name === 'the server fails') await shot(page, 'profile-unavailable', testInfo);
        await auth.profileRule({ mode: 'ok' });
        await open(page);
        await expect(title(page)).toHaveText(exists ? 'Anna' : 'Set up your profile');
      });
    }
  }

  test('Auth does not answer: the guest view, and the profile is not even asked for', async ({ page, context, auth }) => {
    await auth.profile(ANNA, { handle: 'anna', name: 'Anna' });
    await auth.giveSession(context, -30);
    await auth.set({ mode: 'status', status: 503 });
    await open(page);
    await expect(title(page)).toHaveText('Guest');
    await expect(form(page)).toHaveCount(0);
    await expect(edit(page)).toBeDisabled();
    await expect(page.getByText('Not available right now.')).toBeVisible();
  });
});

test('a guest sees the guest profile and how to get an own one', async ({ page, auth }) => {
  await open(page);
  await expect(title(page)).toHaveText('Guest');
  await expect(edit(page)).toBeDisabled();
  await expect(page.getByText(GUEST_NOTE)).toBeVisible();
  expect((await auth.log()).requests).toEqual([]);
});

test('another site cannot save a profile, and the page never holds a token', async ({ page, context, auth }) => {
  await auth.profile(ANNA, { handle: 'anna', bio: 'Old' });
  await auth.giveSession(context, 3600);
  await open(page);
  await edit(page).click();
  await field(page, 'Bio (optional)').fill('New');
  // Take the app's own request, stop it, and send it again as if another site had.
  const sent = page.waitForRequest((r) => r.method() === 'POST');
  await page.route('**/profile', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await save(page).click();
  const request = await sent;
  await expect(form(page)).toContainText('Check your connection');
  const { 'next-action': action, 'content-type': type, 'next-router-state-tree': tree } = request.headers();
  const post = (origin: string) => page.request.post('/profile', { data: request.postDataBuffer()!, maxRedirects: 0, headers: { 'next-action': action, 'content-type': type, 'next-router-state-tree': tree, origin } });
  expect((await post('https://evil.example')).status()).toBeGreaterThanOrEqual(400);
  expect((await auth.profile(ANNA)).writes).toBe(0);
  expect((await post(new URL(page.url()).origin)).status()).toBe(200); // the same request from the app itself works
  expect((await auth.profile(ANNA)).writes).toBe(1);
  expect(await page.content()).not.toMatch(/stub-refresh|eyJ/);
});
