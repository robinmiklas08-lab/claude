import type { BrowserContext, Page } from '@playwright/test';
import { STUB_ANON_KEY, STUB_AUTH, STUB_URL } from './config.mjs';
import { authTest as test, expect, test as offTest } from './fixtures';
import { expectNoHorizontalOverflow, shot, waitForApp } from './helpers';

// Sign-in by e-mail (Step 5B-2B) against the local Auth stand-in. Nothing here reaches a real project.
const [TESTER, INVITED] = STUB_AUTH.accounts;
const SETTINGS = '/profile?tab=settings';
const LINK = `/auth/confirm?token_hash=${STUB_AUTH.linkHash}&type=email`;

const account = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Account', exact: true }) });
const sentNote = (page: Page) => page.getByRole('main').getByRole('status');
const problem = (page: Page) => page.locator('#sign-in-error');
const sessionCookies = async (context: BrowserContext) => (await context.cookies()).filter((c) => /auth-token/.test(c.name));
const signedIn = async (page: Page, email: string = TESTER) => {
  await expect(page).toHaveURL(/\/profile\?tab=settings$/);
  await expect(account(page)).toContainText(`Signed in as ${email}`);
};

/** What a page, or the answer to an action, says about the visitor: guest, signed-in or unavailable. */
const stateIn = (body: string) => /\\?"account\\?":\{\\?"status\\?":\\?"([a-z-]+)/.exec(body)?.[1];

async function askForCode(page: Page, email: string) {
  await page.goto('/sign-in');
  await waitForApp(page);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Email me a code' }).click();
}

async function signIn(page: Page) {
  await askForCode(page, TESTER);
  await page.getByLabel('Code from the email').fill(STUB_AUTH.code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await signedIn(page);
}

test.describe('signing in with a code', () => {
  test('from Settings, through the form, back to Settings', async ({ page, context }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(SETTINGS);
    await waitForApp(page);
    await shot(page, 'auth-settings-guest', testInfo);
    await account(page).getByRole('link', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await expectNoHorizontalOverflow(page);
    await shot(page, 'auth-email', testInfo);
    await page.getByLabel('Email address').fill(`  ${TESTER.toUpperCase()} `);
    await page.getByLabel('Email address').press('Enter');
    await expect(sentNote(page)).toContainText(TESTER);
    await expect(page.getByRole('button', { name: /^New code in \d+ s$/ })).toBeDisabled();
    await expectNoHorizontalOverflow(page);
    await shot(page, 'auth-code', testInfo);
    expect(await sessionCookies(context)).toEqual([]);
    await page.getByLabel('Code from the email').fill('123 456'); // people type spaces
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await signedIn(page);
    await waitForApp(page);
    await expectNoHorizontalOverflow(page);
    await shot(page, 'auth-settings-signed-in', testInfo);
    expect(errors).toEqual([]);
  });

  test('the session is out of reach for page scripts and has no lifetime of its own', async ({ page, context }) => {
    await signIn(page);
    const cookies = await sessionCookies(context);
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) {
      expect(c).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', expires: -1 }); // -1: ends with the browser session
    }
    expect(await page.evaluate(() => document.cookie)).not.toContain('auth-token');
    const seen = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.documentElement.outerHTML);
    expect(seen).not.toMatch(/eyJ[\w-]+\.|stub-refresh/);
  });

  test('a wrong and a malformed code are refused; the right one still works', async ({ page, context }) => {
    await askForCode(page, TESTER);
    const code = page.getByLabel('Code from the email');
    const submit = page.getByRole('button', { name: 'Sign in', exact: true });
    await code.fill('12ab');
    await submit.click();
    await expect(problem(page)).toContainText('only digits');
    await code.fill('654321');
    await submit.click();
    await expect(problem(page)).toContainText('wrong or has expired');
    expect(await sessionCookies(context)).toEqual([]);
    await code.fill(STUB_AUTH.code);
    await submit.click();
    await signedIn(page);
  });

  test('an address without an account gets the same answer, and no account is made', async ({ page, context, auth }) => {
    await askForCode(page, 'stranger@example.test');
    await expect(sentNote(page)).toContainText('has an account, an email with a code and a link is on its way');
    expect(await sessionCookies(context)).toEqual([]);
    await page.getByLabel('Code from the email').fill(STUB_AUTH.code);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(problem(page)).toContainText('wrong or has expired');
    expect((await auth.log()).sessions).toBe(0); // the stand-in also flags a request that would allow a sign-up
  });

  test('an address that asked too often gets the same answer as well', async ({ page, auth }) => {
    await auth.set({ limit: TESTER });
    await askForCode(page, TESTER);
    await expect(sentNote(page)).toContainText('has an account');
    await expect(problem(page)).toBeEmpty();
  });

  test('an invalid address never reaches Auth, and another address can be chosen', async ({ page, auth }) => {
    await askForCode(page, 'not-an-address');
    await expect(problem(page)).toContainText('valid email');
    expect((await auth.log()).requests).toEqual([]);
    await page.getByLabel('Email address').fill(TESTER);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByRole('button', { name: 'Use another email' }).click();
    await expect(page.getByLabel('Email address')).toHaveValue(TESTER);
  });

  test('Auth down or limiting: a clear message, and the form stays', async ({ page, auth }) => {
    await auth.set({ mode: 'status', status: 503 });
    await askForCode(page, TESTER);
    await expect(problem(page)).toContainText('isn’t available right now');
    await auth.set({ mode: 'status', status: 429, code: 'over_request_rate_limit' });
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await expect(problem(page)).toContainText('Too many attempts');
    await auth.set({ mode: 'ok' });
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await expect(page.getByLabel('Code from the email')).toBeVisible();
  });
});

test.describe('signing in with the link', () => {
  test('opening it uses nothing up; the button signs in; it works once', async ({ page, request, auth }, testInfo) => {
    for (let i = 0; i < 2; i++) expect((await request.get(LINK)).status()).toBe(200); // a mail scanner
    expect((await auth.log()).requests).toEqual([]);
    await page.goto(LINK);
    await waitForApp(page);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    await expectNoHorizontalOverflow(page);
    await shot(page, 'auth-link', testInfo);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await signedIn(page);
    await page.goto(LINK);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(problem(page)).toContainText('expired or was already used');
  });

  test('an invitation from the administrator signs the tester in', async ({ page }) => {
    await page.goto(`/auth/confirm?token_hash=${STUB_AUTH.inviteHash}&type=invite`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await signedIn(page, INVITED);
  });

  test('incomplete or strange links offer no button, and no link can choose where to go', async ({ page }) => {
    for (const query of ['', '?type=email', '?token_hash=short&type=email', `?token_hash=${STUB_AUTH.linkHash}&type=recovery`, `?token_hash=${STUB_AUTH.linkHash}&token_hash=x&type=email`]) {
      expect((await page.goto(`/auth/confirm${query}`))?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work');
      await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    }
    await page.goto(`${LINK}&next=https://example.com&redirect_to=https://example.com`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await signedIn(page);
  });
});

test.describe('keeping the session', () => {
  test('it survives a reload and a new tab, and a signed-in visitor skips the sign-in page', async ({ page, context }) => {
    await signIn(page);
    await page.reload();
    await signedIn(page);
    const tab = await context.newPage();
    await tab.goto('/sign-in');
    await signedIn(tab);
  });

  for (const [name, ttl] of [['nearly expired', 30], ['expired', -30]] as const) {
    test(`a session that has ${name} is refreshed once, stored, and then left alone`, async ({ page, context, auth }) => {
      await auth.giveSession(context, ttl);
      const before = await sessionCookies(context);
      const response = await page.goto(SETTINGS);
      await signedIn(page);
      expect(response!.headers()['cache-control']).toContain('no-store');
      const after = await sessionCookies(context);
      expect(after).not.toEqual(before);
      for (const c of after) expect(c).toMatchObject({ httpOnly: true, sameSite: 'Lax', expires: -1 });
      await page.reload();
      await signedIn(page);
      expect(await sessionCookies(context)).toEqual(after);
      expect((await auth.log()).requests.filter((r) => r === 'POST token')).toHaveLength(1);
    });
  }

  test('two pages that refresh at the same moment both stay signed in', async ({ page, context, auth }) => {
    await auth.giveSession(context, -30);
    const tab = await context.newPage();
    await Promise.all([page.goto(SETTINGS), tab.goto(SETTINGS)]);
    await signedIn(page);
    await signedIn(tab);
    await page.reload();
    await signedIn(page);
  });

  test('works with the older shared-secret signature too', async ({ page, auth }) => {
    await auth.set({ alg: 'HS256' });
    await signIn(page);
    await page.reload();
    await signedIn(page);
    expect((await auth.log()).requests).toContain('GET user');
  });

  test('a session that Auth has ended is removed', async ({ page, context, auth }) => {
    await auth.giveSession(context, -30);
    await auth.set({ revoke: 1 });
    await page.goto(SETTINGS);
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    expect(await sessionCookies(context)).toEqual([]);
  });

  test('a forged token is a guest', async ({ page, context }) => {
    await signIn(page);
    const cookies = await sessionCookies(context);
    const session = JSON.parse(Buffer.from(cookies.map((c) => c.value).join('').replace(/^base64-/, ''), 'base64url').toString()) as { access_token: string; user: { email: string } };
    const [head, body, signature] = session.access_token.split('.');
    const claims = { ...(JSON.parse(Buffer.from(body, 'base64url').toString()) as object), sub: '11111111-1111-4111-8111-111111111111', email: 'victim@example.test' };
    session.access_token = [head, Buffer.from(JSON.stringify(claims)).toString('base64url'), signature].join('.');
    session.user.email = 'victim@example.test';
    await context.clearCookies();
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
    await context.addCookies([{ name: cookies[0].name.replace(/\.\d+$/, ''), value, domain: '127.0.0.1', path: '/' }]);
    await page.goto(SETTINGS);
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('victim');
  });
});

test.describe('Auth does not answer', () => {
  const OUTAGES = [
    ['too slow', { mode: 'slow', ms: 20_000 }],
    ['down', { mode: 'status', status: 503 }],
    ['connection lost', { mode: 'drop' }],
    ['rate limited', { mode: 'status', status: 429, code: 'over_request_rate_limit' }],
    ['an unknown refusal', { mode: 'status', status: 401, code: 'no_api_key' }],
  ] as const;

  for (const [name, outage] of OUTAGES) {
    test(`${name}: a guest view within the time limit, and the session is kept`, async ({ page, context, auth }) => {
      await auth.giveSession(context, -30); // expired: only a refresh can continue the session
      await auth.set(outage);
      const before = await sessionCookies(context);
      expect(before.length).toBeGreaterThan(0);
      const started = Date.now();
      const response = await page.goto(SETTINGS, { waitUntil: 'domcontentloaded' });
      expect(Date.now() - started).toBeLessThan(4500);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Guest');
      await expect(account(page)).toContainText('You haven’t been signed out');
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toHaveCount(0);
      expect(await sessionCookies(context)).toEqual(before);
      await auth.set({ mode: 'ok' });
      await page.goto(SETTINGS);
      await signedIn(page); // nobody had to sign in again
    });
  }

  for (const [name, outage] of [['down', { mode: 'status', status: 503 }], ['connection lost', { mode: 'drop' }]] as const) {
    test(`${name} for a moment: the page keeps to what the middleware found, and the session is kept`, async ({ page, context, auth }) => {
      await auth.set({ alg: 'HS256' }); // Auth itself has to check such a token, so the page would get a good answer if it asked again
      await auth.giveSession(context, 3600);
      const before = await sessionCookies(context);
      expect(before.length).toBeGreaterThan(0);
      await auth.set({ ...outage, only: 'user', times: 1 });
      expect(stateIn(await (await page.request.get(SETTINGS)).text())).toBe('unavailable');
      expect((await auth.log()).requests).toEqual(['GET user']);
      expect(await sessionCookies(context)).toEqual(before);
      expect(stateIn(await (await page.request.get(SETTINGS)).text())).toBe('signed-in');
    });
  }

  test('nobody can claim an outage from outside', async ({ page, context, auth }) => {
    const state = async () => stateIn(await (await page.request.get(SETTINGS, { headers: { 'x-resto-auth-unavailable': '1' } })).text());
    expect(await state()).toBe('guest');
    expect((await auth.log()).requests).toEqual([]);
    await auth.giveSession(context, 3600);
    expect(await state()).toBe('signed-in');
  });

  test('the catalogue never asks Auth, signed in or not', async ({ page, auth }) => {
    await signIn(page);
    await auth.set({ mode: 'slow', ms: 20_000 });
    const before = (await auth.log()).requests.length;
    for (const path of ['/', '/search', '/feed', '/rewards']) {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['set-cookie']).toBeUndefined();
    }
    expect((await auth.log()).requests.length).toBe(before);
  });
});

test.describe('signing out', () => {
  test('ends the session on the server and here, and keeps what this browser stored', async ({ page, context, auth }) => {
    await signIn(page);
    await waitForApp(page);
    const activity = await page.evaluate(() => localStorage.getItem('resto:state:supabase:v1'));
    expect(activity).toBeTruthy();
    await expect(account(page)).toContainText('stays here when you sign out');
    await account(page).getByRole('button', { name: 'Sign out' }).click();
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    expect(await sessionCookies(context)).toEqual([]);
    expect(await auth.log()).toMatchObject({ sessions: 0 });
    expect(await page.evaluate(() => localStorage.getItem('resto:state:supabase:v1'))).toBe(activity);
    await page.goBack();
    await page.reload();
    await expect(page.getByRole('main')).not.toContainText('Signed in as');
  });

  for (const [name, outage] of [['slow', { mode: 'slow', ms: 20_000 }], ['down', { mode: 'drop' }]] as const) {
    test(`works on this device while Auth is ${name}`, async ({ page, context, auth }) => {
      await signIn(page);
      await waitForApp(page);
      await auth.set(outage);
      await account(page).getByRole('button', { name: 'Sign out' }).click();
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
      expect(await sessionCookies(context)).toEqual([]);
    });
  }

  for (const [name, outage] of [['cannot be reached', { mode: 'drop' }], ['answers 503', { mode: 'status', status: 503 }]] as const) {
    test(`Auth ${name} for an expired session: the first answer is already the guest page`, async ({ page, context, auth }) => {
      await signIn(page);
      await waitForApp(page);
      await auth.giveSession(context, -30); // the middleware has to ask Auth, and marks the request
      await auth.set(outage);
      const answers: string[] = [];
      await page.route('**/profile*', async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        answers.push(`${route.request().method()} ${stateIn(await response.text())}`);
        await route.fulfill({ response });
      });
      await account(page).getByRole('button', { name: 'Sign out' }).click();
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
      expect(answers[0]).toBe('POST guest');
      expect(answers.join()).not.toContain('unavailable');
      expect(await sessionCookies(context)).toEqual([]);
      expect((await context.cookies()).map((c) => c.name)).toContain('resto-signed-out');
      await page.unroute('**/profile*');
      await page.reload();
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    });
  }

  test('another device stays signed in', async ({ page, browser, authApp }) => {
    await signIn(page);
    const other = await browser.newContext({ baseURL: authApp.url });
    try {
      const device = await other.newPage();
      await signIn(device);
      await waitForApp(page);
      await account(page).getByRole('button', { name: 'Sign out' }).click();
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
      await device.reload();
      await signedIn(device);
    } finally {
      await other.close();
    }
  });
});

test.describe('signing out while the session is being refreshed', () => {
  const guest = async (page: Page, context: BrowserContext) => {
    await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Signed in as');
    expect(await sessionCookies(context)).toEqual([]);
  };
  const signOut = (page: Page) => account(page).getByRole('button', { name: 'Sign out' }).click();

  test('the refresh ends first: the refreshed session is signed out, here and on the server', async ({ page, context, auth }) => {
    await auth.giveSession(context, -30);
    await page.goto(SETTINGS);
    await signedIn(page);
    await waitForApp(page);
    expect((await auth.log()).requests).toContain('POST token');
    await signOut(page);
    await guest(page, context);
    expect((await auth.log()).sessions).toBe(0);
    await page.reload();
    await guest(page, context);
  });

  test('the sign-out itself has to refresh first: the same', async ({ page, context, auth }) => {
    await auth.giveSession(context, 3600);
    await page.goto(SETTINGS);
    await waitForApp(page);
    await auth.set({ revoke: 1 });
    await auth.giveSession(context, -30);
    await signOut(page);
    await guest(page, context);
    expect(await auth.log()).toMatchObject({ sessions: 0, requests: expect.arrayContaining(['POST token', 'POST logout']) as string[] });
    await page.reload();
    await guest(page, context);
  });

  const SIGN_OUTS = [
    ['works', { mode: 'ok' }, 0],
    ['fails', { mode: 'status', status: 500, only: 'logout' }, 1],
    ['cannot reach Auth', { mode: 'drop' }, 1],
  ] as const;
  for (const [name, rule, sessionsLeft] of SIGN_OUTS) {
    test(`the sign-out ends first and ${name}: the late answer does not bring the session back, and a new sign-in works`, async ({ page, context, auth }) => {
      await signIn(page);
      await waitForApp(page);
      await auth.set({ revoke: 1 });
      await auth.giveSession(context, -30); // expired, so the next visit refreshes it
      await auth.set({ mode: 'late', only: 'token', ms: 2300, times: 1 });
      const other = await context.newPage();
      const visit = other.goto(SETTINGS);
      await expect.poll(async () => (await auth.log()).requests).toContain('POST token'); // the server has renewed the session already
      await auth.set(rule);
      await signOut(page);
      await guest(page, context);
      expect((await auth.log()).sessions).toBe(sessionsLeft);

      await visit;
      const returned = await sessionCookies(context);
      expect(returned.length).toBeGreaterThan(0); // the late answer did put the cookie back; otherwise this test proves nothing
      await auth.set({ mode: 'ok' });
      const asked = (await auth.log()).requests.length;
      await page.reload();
      await guest(page, context);
      await other.reload();
      await guest(other, context);
      expect((await auth.log()).requests.length).toBe(asked);

      await signIn(page);
      await page.reload();
      await signedIn(page); // the new session is not blocked
      await context.clearCookies({ name: /auth-token/ });
      await context.addCookies(returned);
      await page.reload();
      await guest(page, context); // and the old one still is
    });
  }
});

test.describe('refresh tokens that were used before', () => {
  /** Another client renews the session `times` times, so the browser's token falls behind. */
  async function fallBehind(context: BrowserContext, times: number) {
    const [cookie] = await sessionCookies(context);
    let { refresh_token: token } = JSON.parse(Buffer.from(cookie.value.replace('base64-', ''), 'base64url').toString()) as { refresh_token: string };
    for (let i = 0; i < times; i++) {
      const res = await fetch(`${STUB_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: STUB_ANON_KEY }, body: JSON.stringify({ refresh_token: token }) });
      ({ refresh_token: token } = (await res.json()) as { refresh_token: string });
    }
  }

  test('renewed on the server, but the answer came after the time limit: the session is kept and goes on later', async ({ page, context, auth }) => {
    await auth.giveSession(context, -30);
    const before = await sessionCookies(context);
    await auth.set({ mode: 'late', only: 'token', ms: 3500 });
    await page.goto(SETTINGS);
    await expect(account(page)).toContainText('You haven’t been signed out');
    await page.waitForTimeout(1000); // the answer has arrived by now
    expect(await sessionCookies(context)).toEqual(before);
    await auth.set({ mode: 'ok', age: 3600 });
    await page.goto(SETTINGS);
    await signedIn(page);
  });

  for (const [name, times, age, kept] of [['one step old, an hour later', 1, 3600, true], ['two steps old, within 10 seconds', 2, 5, true], ['two steps old, later', 2, 11, false]] as const) {
    test(`${name}: ${kept ? 'still signed in' : 'the session is over, and signing in again works'}`, async ({ page, context, auth }) => {
      await auth.giveSession(context, -30);
      await fallBehind(context, times);
      await auth.set({ age });
      await page.goto(SETTINGS);
      if (kept) return signedIn(page);
      await expect(account(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
      expect(await sessionCookies(context)).toEqual([]);
      expect((await auth.log()).sessions).toBe(0);
      await signIn(page);
    });
  }
});

test('a request from another site cannot run a sign-in action', async ({ page, request }) => {
  await page.goto(LINK);
  const id = await page.evaluate(() => document.querySelector<HTMLInputElement>('input[name^="$ACTION_"]')?.name ?? '');
  expect(id).not.toBe('');
  const fields = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLInputElement>('main form input')].map((i) => [i.name, i.value])));
  const response = await request.post(LINK, { multipart: fields, headers: { origin: 'https://evil.example' } });
  expect(response.status()).toBeGreaterThanOrEqual(400);
  expect(response.headers()['set-cookie']).toBeUndefined();
});

offTest.describe('sign-in switched off (the default)', () => {
  offTest('no sign-in pages, a disabled Sign out, and not one request to Auth, even with an old session cookie', async ({ page, context, stub }) => {
    await context.addCookies([{ name: 'sb-127-auth-token', value: 'base64-e30', domain: '127.0.0.1', path: '/', httpOnly: true }]);
    for (const path of ['/sign-in', LINK]) expect((await page.goto(path))?.status()).toBe(404);
    await page.goto(SETTINGS);
    await waitForApp(page);
    await expect(account(page).getByRole('button', { name: 'Sign out' })).toBeDisabled();
    await expect(account(page)).toContainText('Sign-in and cloud sync aren’t available yet.');
    await expect(account(page).getByRole('link')).toHaveCount(0);
    await stub.expectNoFlags(); // any request to Auth would be flagged here
  });
});
