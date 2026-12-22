import { expect, test } from '@playwright/test';
import { FLOW_MAX_AGE, isFlowCookie, isGoogleEnabled, isSessionCookie, siteOrigin } from '../../lib/auth/config';
import { finishGoogle, startGoogle } from '../../lib/auth/google';
import type { AuthOptions, CookieJar, CookieToSet } from '../../lib/auth/session';

// Sign-in with Google without a browser or a server: every request is answered by the fake fetch below.
const ON = {
  RESTO_DATA_SOURCE: 'supabase', RESTO_ENVIRONMENT: 'development', RESTO_AUTH_ENABLED: 'true', RESTO_AUTH_GOOGLE_ENABLED: 'true',
  RESTO_SITE_URL: 'https://resto.example',
};
const AUTH = 'http://127.0.0.1:1';
const CODE = '0f0f0f0f-1111-4111-8111-222222222222';
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
test.beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = AUTH;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake';
});
test.afterAll(() => {
  for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['NEXT_PUBLIC_SUPABASE_ANON_KEY', saved.key]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function browser() {
  const cookies = new Map<string, string>();
  const written: CookieToSet[] = [];
  const jar: CookieJar = {
    getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
    setAll: (all) => {
      written.push(...all);
      for (const c of all) if (c.options.maxAge === 0) cookies.delete(c.name); else cookies.set(c.name, c.value);
    },
  };
  const names = (test: (name: string) => boolean) => [...cookies.keys()].filter(test);
  const stored = () => names(isSessionCookie).sort().map((n) => cookies.get(n)).join('').replace('base64-', '');
  return { cookies, written, jar, flow: () => names(isFlowCookie), session: () => names(isSessionCookie), stored: () => Buffer.from(stored(), 'base64url').toString() };
}

const session = () => ({
  access_token: `${b64({ alg: 'ES256' })}.${b64({ sub: 'user-1', exp: 9e9, session_id: CODE })}.x`, refresh_token: 'our-refresh-token', token_type: 'bearer',
  expires_in: 3600, expires_at: 9e9, user: { id: 'user-1', email: 'a@example.test' }, provider_token: 'google-access', provider_refresh_token: 'google-refresh',
});
type Answer = () => Response | Promise<Response>;
function answering(answer: Answer) {
  const asked: { path: string; body: Record<string, string> }[] = [];
  const options: AuthOptions = {
    env: ON, timeoutMs: 400,
    fetch: async (input, init) => {
      const url = new URL(String(input));
      asked.push({ path: url.pathname + url.search, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, string> });
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        Promise.resolve(answer()).then(resolve, reject);
      });
    },
  };
  return { asked, options };
}
const never = answering(() => { throw new Error('must not be asked'); });
const refusal = (status: number, code: string) => () => Response.json({ code: status, error_code: code, msg: 'x' }, { status });
const back = (query: string) => new URLSearchParams(query);

test.describe('the switch', () => {
  test('needs sign-in, its own switch and the address of the app', () => {
    expect(isGoogleEnabled(ON)).toBe(true);
    for (const [name, values] of Object.entries({
      RESTO_AUTH_GOOGLE_ENABLED: [undefined, '', 'false', 'TRUE', '1', ' true'],
      RESTO_AUTH_ENABLED: [undefined, 'false'],
      RESTO_DATA_SOURCE: [undefined, 'demo'],
      RESTO_ENVIRONMENT: [undefined],
      RESTO_SITE_URL: [undefined, '', 'resto.example'],
    })) for (const value of values) expect(isGoogleEnabled({ ...ON, [name]: value }), `${name}=${value}`).toBe(false);
  });

  test('the address is an origin and nothing more: https, or http on a development machine', () => {
    const dev = (RESTO_SITE_URL: string) => siteOrigin({ RESTO_SITE_URL, RESTO_ENVIRONMENT: 'development' });
    expect(dev('https://resto.example')).toBe('https://resto.example');
    expect(dev(' https://resto.example/ ')).toBe('https://resto.example');
    expect(dev('http://localhost:3000')).toBe('http://localhost:3000');
    for (const url of ['http://resto.example', 'http://127.0.0.1.evil.example', 'https://resto.example/path', 'https://resto.example/?a=1', 'https://resto.example/#a',
      'https://user:pass@resto.example', 'javascript:alert(1)', 'ftp://resto.example', '//resto.example', 'https://']) expect(dev(url), url).toBeNull();
    expect(siteOrigin({ RESTO_SITE_URL: 'http://localhost:3000' })).toBeNull(); // not a development machine
  });
});

test.describe('the start', () => {
  test('goes to Supabase with the fixed way back and asks for nothing extra', async () => {
    const { jar, written, cookies } = browser();
    const url = new URL((await startGoogle(jar, never.options))!);
    expect(url.origin + url.pathname).toBe(`${AUTH}/auth/v1/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      provider: 'google', redirect_to: 'https://resto.example/auth/callback', code_challenge: expect.stringMatching(/^[\w-]{43}$/), code_challenge_method: 's256',
    });
    expect(never.asked).toEqual([]);
    // One secret, for ten minutes, out of reach for scripts, and not in the address.
    expect([...cookies.keys()]).toEqual(['sb-127-auth-token-code-verifier']);
    expect(written).toHaveLength(1);
    expect(written[0].options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: FLOW_MAX_AGE });
    const secret = Buffer.from(written[0].value.replace('base64-', ''), 'base64url').toString().replace(/"/g, '');
    expect(secret.length).toBeGreaterThanOrEqual(43);
    expect(url.href).not.toContain(secret);
  });

  test('its cookie is Secure outside a development machine and never lives as long as a session', async () => {
    const { jar, written } = browser();
    await startGoogle(jar, { env: { ...ON, RESTO_ENVIRONMENT: 'production', RESTO_AUTH_SESSION_HOURS: '168' } });
    expect(written[0].options).toMatchObject({ secure: true, maxAge: FLOW_MAX_AGE });
  });

  test('without the address of the app there is no start', async () => {
    const { jar, cookies } = browser();
    expect(await startGoogle(jar, { env: { ...ON, RESTO_SITE_URL: undefined } })).toBeNull();
    expect(cookies.size).toBe(0);
  });
});

/** A browser with an earlier session that has started a sign-in with Google. */
async function started() {
  const b = browser();
  b.cookies.set('sb-127-auth-token', 'earlier');
  await startGoogle(b.jar, never.options);
  expect(b.flow()).toHaveLength(1);
  b.written.length = 0;
  return b;
}
function expectOnlySecretGone(b: ReturnType<typeof browser>, what?: string) {
  expect([...b.cookies], what).toEqual([['sb-127-auth-token', 'earlier']]);
  expect(b.written.map((c) => [c.name, c.value, c.options.maxAge]), what).toEqual([['sb-127-auth-token-code-verifier', '', 0]]);
  expect(b.written[0].options).toMatchObject({ path: '/', httpOnly: true, sameSite: 'lax' });
}

test.describe('the way back', () => {
  test('a code with its secret signs in; Google’s own tokens are thrown away and the secret is gone', async () => {
    const b = browser();
    await startGoogle(b.jar, never.options);
    const { asked, options } = answering(() => Response.json(session()));
    expect(await finishGoogle(b.jar, back(`code=${CODE}`), options)).toBeNull();
    expect(asked).toEqual([{ path: '/auth/v1/token?grant_type=pkce', body: { auth_code: CODE, code_verifier: expect.any(String) } }]);
    expect(b.flow()).toEqual([]);
    expect(b.stored()).toContain('our-refresh-token');
    expect(b.stored()).not.toMatch(/google-access|google-refresh|provider_/);
    for (const c of b.written.filter((w) => isSessionCookie(w.name) && w.value)) {
      expect(c.options).toMatchObject({ httpOnly: true, sameSite: 'lax' });
      expect(c.options.maxAge).toBeUndefined();
    }
  });

  test('somebody else’s code in a browser that started nothing: Auth is not even asked', async () => {
    const b = browser();
    const { asked, options } = answering(() => Response.json(session()));
    expect(await finishGoogle(b.jar, back(`code=${CODE}`), options)).toBe('failed');
    expect(asked).toEqual([]);
    expect(b.session()).toEqual([]);
  });

  test('strange addresses are refused without a request; an earlier session stays and the secret is gone', async () => {
    for (const query of ['', 'code=', 'code=short', `code=${CODE}&code=${CODE}`, `code=${CODE}%0d%0aX`, `code=${'a'.repeat(500)}`, `next=https://evil.example`]) {
      const b = await started();
      expect(await finishGoogle(b.jar, back(query), never.options), query).toBe('failed');
      expectOnlySecretGone(b, query);
    }
    expect(never.asked).toEqual([]);
  });

  test('refusals from Google and Supabase become one of our own few answers; an earlier session stays and the secret is gone', async () => {
    for (const [query, answer] of [
      ['error=access_denied&error_description=The+user+denied', 'cancelled'],
      ['error=access_denied&error_code=signup_disabled', 'no-account'],
      ['error=access_denied&error_code=user_banned', 'failed'],
      ['error=server_error&error_code=unexpected_failure&error_description=%3Cscript%3E', 'failed'],
      [`error=access_denied&code=${CODE}`, 'cancelled'],
    ]) {
      const b = await started();
      expect(await finishGoogle(b.jar, back(query), never.options), query).toBe(answer);
      expectOnlySecretGone(b, query);
    }
  });

  test('after a cancelled try the next one works at once, and with nothing started no cookie is written', async () => {
    const b = await started();
    expect(await finishGoogle(b.jar, back('error=access_denied'), never.options)).toBe('cancelled');
    b.written.length = 0;
    expect(await finishGoogle(b.jar, back('error=access_denied'), never.options)).toBe('cancelled');
    expect(b.written).toEqual([]);
    await startGoogle(b.jar, never.options);
    expect(await finishGoogle(b.jar, back(`code=${CODE}`), answering(() => Response.json(session())).options)).toBeNull();
    expect(b.stored()).toContain('our-refresh-token');
    expect(b.flow()).toEqual([]);
  });

  for (const [name, answer, problem] of [
    ['an expired code', refusal(422, 'flow_state_expired'), 'failed'],
    ['a used code', refusal(404, 'flow_state_not_found'), 'failed'],
    ['a wrong secret', refusal(400, 'bad_code_verifier'), 'failed'],
    ['a rate limit', refusal(429, 'over_request_rate_limit'), 'unavailable'],
    ['Auth fails', refusal(500, 'unexpected_failure'), 'unavailable'],
    ['the connection is lost', () => Promise.reject(new TypeError('fetch failed')), 'unavailable'],
    ['an answer that is not JSON', () => new Response('<html>'), 'unavailable'],
    ['no answer', () => new Promise<Response>(() => {}), 'unavailable'],
  ] as [string, Answer, string][]) {
    test(`${name}: "${problem}", an earlier session stays, and the secret is gone`, async () => {
      const b = await started();
      expect(await finishGoogle(b.jar, back(`code=${CODE}`), answering(answer).options)).toBe(problem);
      expect(b.cookies.get('sb-127-auth-token')).toBe('earlier');
      expect(b.flow()).toEqual([]);
    });
  }

  test('an answer after the time limit signs nobody in', async () => {
    const b = browser();
    await startGoogle(b.jar, never.options);
    const late: typeof fetch = () => new Promise((resolve) => setTimeout(() => resolve(Response.json(session())), 300)); // ignores the abort
    expect(await finishGoogle(b.jar, back(`code=${CODE}`), { env: ON, timeoutMs: 100, fetch: late })).toBe('unavailable');
    await new Promise((r) => setTimeout(r, 400));
    expect(b.session()).toEqual([]);
  });
});
