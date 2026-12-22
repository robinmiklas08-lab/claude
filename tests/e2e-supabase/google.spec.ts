import type { BrowserContext, Page } from '@playwright/test';
import { APP_URL, STUB_AUTH, STUB_URL } from './config.mjs';
import { type AuthStub, authTest, expect, googleTest as test, test as offTest } from './fixtures';
import { expectNoHorizontalOverflow, shot, waitForApp } from './helpers';

// Sign-in with Google (Step 5B-2C). The stand-in plays Supabase and Google; nothing here reaches either of them.
const [TESTER, INVITED] = STUB_AUTH.accounts;
const SETTINGS = '/profile?tab=settings';
const CALLBACK = '/auth/callback';

const account = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Account', exact: true }) });
const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });
const problem = (page: Page) => page.getByRole('main').getByRole('alert').first();
const named = async (context: BrowserContext, pattern: RegExp) => (await context.cookies()).filter((c) => pattern.test(c.name));
const sessionCookies = (context: BrowserContext) => named(context, /auth-token(\.\d+)?$/);
const flowCookies = (context: BrowserContext) => named(context, /code-verifier$/);
const signedIn = async (page: Page, email: string = TESTER) => {
  await expect(page).toHaveURL(/\/profile\?tab=settings$/);
  await expect(account(page)).toContainText(`Signed in as ${email}`);
};
const start = async (page: Page) => {
  await page.goto('/sign-in');
  await waitForApp(page);
  await google(page).click();
};
/** Follows the flow to "Google" and hands out the address that the browser would come back to. */
async function stopBeforeCallback(page: Page, auth: AuthStub): Promise<string> {
  await auth.set({ stop: 1 });
  await start(page);
  const address = await page.getByRole('link', { name: 'Back' }).getAttribute('href');
  await auth.set({ stop: 0 });
  return address!;
}

test.describe('signing in with Google', () => {
  test('from the sign-in page to Settings; the session survives a reload and a new tab', async ({ page, context, auth }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/sign-in');
    await waitForApp(page);
    await expect(page.getByLabel('Email address')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, 'google-sign-in', testInfo);
    await google(page).click();
    await signedIn(page);
    await page.reload();
    await signedIn(page);
    const tab = await context.newPage();
    await tab.goto('/sign-in');
    await signedIn(tab);
    expect(errors).toEqual([]);
    expect((await auth.log()).requests.filter((r) => /authorize|token/.test(r))).toEqual(['GET authorize', 'POST token']);
  });

  test('cookies: a session like any other, no secret left behind, and nothing of Google', async ({ page, context }) => {
    await start(page);
    await signedIn(page);
    expect(await flowCookies(context)).toEqual([]);
    const cookies = await sessionCookies(context);
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) expect(c).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', expires: -1 });
    const stored = Buffer.from(cookies.map((c) => c.value).join('').replace('base64-', ''), 'base64url').toString();
    expect(stored).toContain('refresh_token');
    expect(stored).not.toMatch(new RegExp(`${STUB_AUTH.googleToken}|provider_token|provider_refresh_token`));
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/auth-token|verifier/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.documentElement.outerHTML)).not.toMatch(/stub-google-token|stub-refresh|stub-auth-code/);
  });

  test('a tester who was only invited gets in at once', async ({ page, auth }) => {
    await auth.set({ google: INVITED });
    await start(page);
    await signedIn(page, INVITED);
  });

  test('works without JavaScript', async ({ browser, authApp }) => {
    const context = await browser.newContext({ baseURL: authApp.url, javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto('/sign-in');
      await google(page).click();
      await expect(page).toHaveURL(/\/profile\?tab=settings$/);
      expect((await sessionCookies(context)).length).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  });

  test('signing out works as before, and signing in again too', async ({ page, context, auth }) => {
    await start(page);
    await signedIn(page);
    await waitForApp(page);
    const old = await sessionCookies(context);
    await account(page).getByRole('button', { name: 'Sign out' }).click();
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    expect((await auth.log()).sessions).toBe(0);
    await context.addCookies(old); // the late answer to another tab
    await page.reload();
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    await start(page);
    await signedIn(page);
    await page.reload();
    await signedIn(page);
  });

  test('the code from the email still works next to it', async ({ page }) => {
    await page.goto('/sign-in');
    await waitForApp(page);
    await page.getByLabel('Email address').fill(TESTER);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByLabel('Code from the email').fill(STUB_AUTH.code);
    await expect(google(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await signedIn(page);
  });

  test('the Back button from Google leaves a page that still works', async ({ page, auth }) => {
    await auth.set({ stop: 1 });
    await start(page);
    await expect(page.getByRole('heading', { name: 'Stand-in for Google' })).toBeVisible();
    await auth.set({ stop: 0 });
    await page.goBack();
    await waitForApp(page);
    await google(page).click();
    await signedIn(page);
  });
});

test.describe('no sign-in', () => {
  for (const [who, text] of [['stranger@example.test', 'no RESTO account for this Google address'], ['cancel', 'was cancelled']] as const) {
    test(`${who}: a clear message, no session, no secret left, and the next try works at once`, async ({ page, context, auth }, testInfo) => {
      await auth.set({ google: who, stop: 1 });
      await start(page);
      await expect(page.getByRole('heading', { name: 'Stand-in for Google' })).toBeVisible();
      expect(await flowCookies(context)).toHaveLength(1); // the sign-in has really started
      await auth.set({ stop: 0 });
      await page.getByRole('link', { name: 'Back' }).click();
      await expect(problem(page)).toContainText(text);
      await expectNoHorizontalOverflow(page);
      if (who !== 'cancel') await shot(page, 'google-no-account', testInfo);
      expect(await flowCookies(context)).toEqual([]);
      expect(await sessionCookies(context)).toEqual([]);
      expect((await auth.log()).sessions).toBe(0);
      expect(page.url()).not.toMatch(/error|denied|allowed/);
      await auth.set({ google: TESTER });
      await waitForApp(page);
      await google(page).click();
      await signedIn(page);
    });
  }

  test('an expired code and a used code', async ({ page, context, auth }) => {
    let address = await stopBeforeCallback(page, auth);
    await auth.set({ age: 301 });
    await page.goto(address);
    await expect(problem(page)).toContainText('didn’t work');
    expect(await sessionCookies(context)).toEqual([]);
    address = await stopBeforeCallback(page, auth);
    await page.goto(address);
    await signedIn(page);
    await context.clearCookies();
    await page.goto(address);
    await expect(problem(page)).toContainText('didn’t work');
  });

  for (const [name, rule] of [['down', { mode: 'status', status: 503 }], ['disconnected', { mode: 'drop' }], ['too late', { mode: 'late', ms: 11_000 }]] as const) {
    test(`Auth is ${name} at the last step: a message, nobody signed in, and a new try works`, async ({ page, context, auth }) => {
      await auth.set({ ...rule, only: 'token' });
      await start(page);
      await expect(problem(page)).toContainText('isn’t available right now', { timeout: 15_000 });
      await page.waitForTimeout(name === 'too late' ? 1500 : 0);
      expect(await sessionCookies(context)).toEqual([]);
      expect(await flowCookies(context)).toEqual([]);
      await auth.set({ mode: 'ok' });
      await start(page);
      await signedIn(page);
    });
  }
});

test.describe('attacks on the way back', () => {
  test('a link with the attacker’s code does not sign the victim in', async ({ page, browser, authApp, auth }) => {
    const address = await stopBeforeCallback(page, auth); // the attacker’s own sign-in, stopped at the last step
    const other = await browser.newContext({ baseURL: authApp.url });
    try {
      const victim = await other.newPage();
      await victim.goto(address);
      await expect(problem(victim)).toContainText('didn’t work');
      expect(await sessionCookies(other)).toEqual([]);
      expect((await auth.log()).requests).not.toContain('POST token'); // nothing was even tried
      // Also when the victim has started a sign-in: the secrets do not match.
      await auth.set({ stop: 1 });
      await start(victim);
      await expect(victim.getByRole('heading', { name: 'Stand-in for Google' })).toBeVisible();
      await victim.goto(address);
      await expect(problem(victim)).toContainText('didn’t work');
      expect(await sessionCookies(other)).toEqual([]);
      expect((await auth.log()).sessions).toBe(0);
    } finally {
      await other.close();
    }
  });

  test('no address and no header can choose where to go', async ({ page, context, auth }) => {
    const address = await stopBeforeCallback(page, auth);
    const evil = 'https://evil.example';
    const cookie = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const response = await fetch(`${address}&next=${evil}&redirect_to=${evil}`, { redirect: 'manual', headers: { cookie, 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' } });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(SETTINGS);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  });

  test('a wrong Host header does not change the way back that Supabase is given', async ({ page, request }) => {
    await page.goto('/sign-in');
    const form = page.locator('main form').first();
    const multipart = Object.fromEntries(await form.locator('input').evaluateAll((all) => (all as HTMLInputElement[]).map((i) => [i.name, i.value] as [string, string])));
    const send = (headers: Record<string, string>) => request.post('/sign-in', { multipart, maxRedirects: 0, headers });
    const spoofed = await send({ 'x-forwarded-host': 'evil.example', origin: 'https://evil.example' });
    const location = spoofed.headers().location ?? '';
    expect(new URL(location).origin).toBe(STUB_URL);
    expect(new URL(location).searchParams.get('redirect_to')).toBe(`${APP_URL}${CALLBACK}`);
    // Another site cannot start the flow at all.
    const foreign = await send({ origin: 'https://evil.example' });
    expect(foreign.status()).toBeGreaterThanOrEqual(400);
    expect(foreign.headers()['set-cookie']).toBeUndefined();
  });

  test('texts in the address are never shown', async ({ page }) => {
    await page.goto(`${CALLBACK}?error=x&error_code=y&error_description=Call+this+number`);
    await expect(problem(page)).toContainText('didn’t work');
    await expect(page.getByRole('main')).not.toContainText('Call this number');
    for (const value of ['Call+this+number', '__proto__', 'constructor', 'failed&google=failed']) {
      await page.goto(`/sign-in?google=${value}`);
      await expect(google(page)).toBeVisible();
      await expect(page.getByRole('main').getByText(/Call this|didn’t work|native code/)).toHaveCount(0);
    }
  });
});

test.describe('next to an earlier session', () => {
  for (const [name, change] of [
    ['cancelled', { google: 'cancel' }], ['an address without an account', { google: 'stranger@example.test' }], ['a malformed code', '?code=x'], ['a code that Auth refuses', '?code=00000000-0000-4000-8000-000000000000'],
  ] as const) {
    test(`${name}: the session is untouched and only the secret goes`, async ({ page, context, auth }) => {
      if (typeof change !== 'string') await auth.set(change);
      const address = await stopBeforeCallback(page, auth);
      await auth.giveSession(context, 3600); // signed in meanwhile, in another tab
      const before = await sessionCookies(context);
      expect(before).toHaveLength(1);
      expect(await flowCookies(context)).toHaveLength(1);
      await page.goto(typeof change === 'string' ? `${CALLBACK}${change}` : address);
      await signedIn(page);
      expect(await sessionCookies(context)).toEqual(before);
      expect(await flowCookies(context)).toEqual([]);
      expect((await auth.log()).sessions).toBe(1);
    });
  }

  test('a failed way back keeps it, and an expiring one does not overwrite the new session', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600);
    await page.goto(`${CALLBACK}?code=00000000-0000-4000-8000-000000000000`);
    await signedIn(page); // the sign-in page sends a signed-in visitor on
    await context.clearCookies();

    await auth.set({ google: INVITED });
    const address = await stopBeforeCallback(page, auth);
    await auth.giveSession(context, -30); // refreshed by the middleware in the very same request
    await page.goto(address);
    await signedIn(page, INVITED);
    await page.reload();
    await signedIn(page, INVITED);
    expect((await auth.log()).requests.filter((r) => r === 'POST token')).toHaveLength(2);
  });
});

authTest('sign-in without the Google switch: no button, no callback, the page as before', async ({ page, auth }) => {
  await page.goto('/sign-in?google=failed');
  await waitForApp(page);
  await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
  await expect(google(page)).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('Google');
  expect((await page.request.get(`${CALLBACK}?code=00000000-0000-4000-8000-000000000000`, { maxRedirects: 0 })).status()).toBe(404);
  expect((await auth.log()).requests).toEqual([]);
});

offTest('sign-in switched off: the callback does not exist', async ({ request, stub }) => {
  expect((await request.get(`${CALLBACK}?code=00000000-0000-4000-8000-000000000000`, { maxRedirects: 0 })).status()).toBe(404);
  await stub.expectNoFlags();
});
