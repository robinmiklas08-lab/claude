import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  ACCOUNT_PATH, isAuthEnabled, isSessionCookie, sessionCookieMaxAge, sessionCookieOptions, SIGNED_OUT_COOKIE, signedOutCookieOptions,
  signedOutSessions, usesSession, withSignedOutSession,
} from '../../lib/auth/config';
import { endSession, readAuthState, UNAVAILABLE, withAuth, type AuthOptions, type CookieJar, type CookieToSet } from '../../lib/auth/session';

// Sign-in rules without a browser or a server: every request is answered by the fake fetch below.
const SUPABASE = { RESTO_DATA_SOURCE: 'supabase', RESTO_ENVIRONMENT: 'development', RESTO_AUTH_ENABLED: 'true' };
const COOKIE = 'sb-127-auth-token';
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
test.beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:1';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake';
});
test.afterAll(() => {
  for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['NEXT_PUBLIC_SUPABASE_ANON_KEY', saved.key]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function session(ttl: number, claims: object = {}) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const head = `${b64({ alg: 'ES256', kid: 'k', typ: 'JWT' })}.${b64({ sub: 'user-1', email: 'a@example.test', role: 'authenticated', exp, ...claims })}`;
  const signature = crypto.sign('sha256', Buffer.from(head), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { access_token: `${head}.${signature}`, refresh_token: `r${ttl}`, token_type: 'bearer', expires_in: ttl, expires_at: exp, user: { id: 'user-1', email: 'a@example.test' } };
}

function jarWith(value?: object) {
  const written: CookieToSet[] = [];
  const jar: CookieJar = {
    getAll: () => (value ? [{ name: COOKIE, value: `base64-${b64(value)}` }] : []),
    setAll: (cookies) => { written.push(...cookies); },
  };
  return { jar, written };
}

type Answer = () => Response | Promise<Response>;
/** Answers the token endpoint with `token` and everything else like a healthy server. */
function fakeAuth(token: Answer) {
  const asked: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    asked.push(path);
    if (path.endsWith('jwks.json')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k', alg: 'ES256', key_ops: ['verify'] }] });
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      Promise.resolve(token()).then(resolve, reject);
    });
  };
  return { asked, fetchImpl };
}
const refusal = (status: number, code?: string) => () => Response.json({ code: status, ...(code ? { error_code: code } : {}), msg: 'x' }, { status });
const read = (jar: CookieJar, fetchImpl: typeof fetch, options: AuthOptions = {}) => readAuthState(jar, { env: SUPABASE, fetch: fetchImpl, ...options });

test.describe('the switch', () => {
  test('on only with exactly "true", and only in Supabase mode', () => {
    expect(isAuthEnabled(SUPABASE)).toBe(true);
    for (const value of [undefined, '', 'false', 'TRUE', '1', 'yes', ' true']) expect(isAuthEnabled({ ...SUPABASE, RESTO_AUTH_ENABLED: value })).toBe(false);
    expect(isAuthEnabled({ RESTO_AUTH_ENABLED: 'true' })).toBe(false);
    expect(isAuthEnabled({ ...SUPABASE, RESTO_DATA_SOURCE: 'demo' })).toBe(false);
    expect(isAuthEnabled({ ...SUPABASE, RESTO_ENVIRONMENT: undefined })).toBe(false); // Supabase itself is not allowed there
  });

  test('only the profile and the sign-in pages use the session', () => {
    for (const path of ['/profile', '/sign-in', '/auth/confirm']) expect(usesSession(path)).toBe(true);
    for (const path of ['/', '/search', '/feed', '/rewards', '/restaurant/x', '/dish/profile', '/profiles', '/authors']) expect(usesSession(path)).toBe(false);
    expect(ACCOUNT_PATH).toMatch(/^\/(?!\/)/);
  });
});

test.describe('cookies', () => {
  test('HttpOnly always; Secure unless this is a development machine', () => {
    expect(sessionCookieOptions({ RESTO_ENVIRONMENT: 'development' })).toEqual({ path: '/', httpOnly: true, sameSite: 'lax', secure: false });
    for (const env of [{}, { RESTO_ENVIRONMENT: 'production' }, { RESTO_ENVIRONMENT: 'dev' }]) expect(sessionCookieOptions(env)).toMatchObject({ httpOnly: true, secure: true });
  });

  test('the lifetime repeats the Supabase setting, and without one there is none', () => {
    expect(sessionCookieMaxAge({ RESTO_AUTH_SESSION_HOURS: '168' })).toBe(604_800);
    for (const value of [undefined, '', '0', '-1', '1.5', 'week', '99999']) expect(sessionCookieMaxAge({ RESTO_AUTH_SESSION_HOURS: value })).toBeUndefined();
  });

  test('the session cookie and its parts are recognised, nothing else', () => {
    for (const name of ['sb-abc-auth-token', 'sb-abc-auth-token.0', 'sb-abc-auth-token.12']) expect(isSessionCookie(name)).toBe(true);
    for (const name of ['sb-abc-auth-token-code-verifier', 'auth-token', 'sb-auth', 'x-sb-abc-auth-token']) expect(isSessionCookie(name)).toBe(false);
  });

  test('a refreshed session is written with these options and never with the 400 days of the library', async () => {
    for (const [hours, maxAge] of [[undefined, undefined], ['24', 86_400]] as const) {
      const { jar, written } = jarWith(session(-10));
      const { fetchImpl } = fakeAuth(() => Response.json(session(3600)));
      expect(await read(jar, fetchImpl, { env: { RESTO_AUTH_SESSION_HOURS: hours } })).toEqual({ status: 'signed-in', user: { id: 'user-1', email: 'a@example.test' } });
      const kept = written.filter((c) => c.value !== '');
      expect(kept.length).toBeGreaterThan(0);
      for (const c of kept) expect(c.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
      for (const c of kept) expect(c.options.maxAge).toBe(maxAge);
    }
  });
});

test.describe('who is visiting', () => {
  test('without a session cookie Auth is never asked', async () => {
    const { asked, fetchImpl } = fakeAuth(refusal(500));
    expect(await read(jarWith().jar, fetchImpl)).toEqual({ status: 'guest' });
    expect(asked).toEqual([]);
  });

  test('a valid token is verified without asking about the user', async () => {
    const { jar, written } = jarWith(session(3600));
    const { asked, fetchImpl } = fakeAuth(refusal(500));
    expect((await read(jar, fetchImpl)).status).toBe('signed-in');
    expect(asked.filter((p) => !p.endsWith('jwks.json'))).toEqual([]);
    expect(written).toEqual([]);
  });

  test('a changed token and an anonymous sign-in are guests', async () => {
    const good = session(3600);
    const [head, , signature] = good.access_token.split('.');
    const forged = { ...good, access_token: `${head}.${b64({ sub: 'victim', exp: good.expires_at })}.${signature}` };
    const { fetchImpl } = fakeAuth(refusal(500));
    expect(await read(jarWith(forged).jar, fetchImpl)).toEqual({ status: 'guest' });
    expect(await read(jarWith(session(3600, { is_anonymous: true })).jar, fetchImpl)).toEqual({ status: 'guest' });
  });

  test('an unreadable cookie is a guest, not an error', async () => {
    const { fetchImpl } = fakeAuth(refusal(500));
    for (const value of ['', 'x', 'base64-%%%', 'base64-e30', `base64-${b64({ access_token: 'a.b.c', refresh_token: 'r', expires_at: 9e9 })}`]) {
      const state = await read({ getAll: () => [{ name: COOKIE, value }], setAll: () => {} }, fetchImpl);
      expect(state.status, value).not.toBe('signed-in');
    }
  });
});

test.describe('an outage is not a sign-out', () => {
  const outages: [string, Answer][] = [
    ['no answer', () => new Promise<Response>(() => {})],
    ['network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['500', refusal(500, 'unexpected_failure')],
    ['503 page', () => new Response('<html>', { status: 503 })],
    ['rate limit', refusal(429, 'over_request_rate_limit')],
    ['wrong key', refusal(401)],
    ['404 page', () => new Response('nothing here', { status: 404 })],
  ];
  for (const [name, answer] of outages) {
    test(`${name}: unavailable in time, and no cookie is touched`, async () => {
      const { jar, written } = jarWith(session(-10));
      const started = Date.now();
      expect(await read(jar, fakeAuth(answer).fetchImpl, { timeoutMs: 600 })).toEqual({ status: 'unavailable' });
      expect(Date.now() - started).toBeLessThan(1500);
      expect(written).toEqual([]);
    });
  }

  test('one short failure is repeated and nobody notices', async () => {
    let calls = 0;
    const { jar } = jarWith(session(-10));
    const { fetchImpl } = fakeAuth(() => (++calls === 1 ? refusal(503)() : Response.json(session(3600))));
    expect((await read(jar, fetchImpl)).status).toBe('signed-in');
  });

  test('an answer that comes too late changes nothing', async () => {
    const { jar, written } = jarWith(session(-10));
    const late: typeof fetch = () => new Promise((resolve) => setTimeout(() => resolve(Response.json(session(3600))), 300)); // ignores the abort
    expect(await withAuth(jar, (auth) => auth.getSession(), { env: SUPABASE, fetch: late, timeoutMs: 100 })).toBe(UNAVAILABLE);
    await new Promise((r) => setTimeout(r, 500));
    expect(written).toEqual([]);
  });

  for (const code of ['refresh_token_not_found', 'refresh_token_already_used', 'session_expired', 'user_banned']) {
    test(`${code}: the session really is over and its cookie goes`, async () => {
      const { jar, written } = jarWith(session(-10));
      expect(await read(jar, fakeAuth(refusal(400, code)).fetchImpl)).toEqual({ status: 'guest' });
      expect(written.length).toBeGreaterThan(0);
      for (const c of written) expect(c).toMatchObject({ value: '', options: { maxAge: 0 } });
    });
  }
});

test.describe('a page never refreshes', () => {
  test('a token that is still valid is used, an expired one is "unavailable", and Auth is not asked for a new one', async () => {
    const { asked, fetchImpl } = fakeAuth(() => Response.json(session(3600)));
    expect((await read(jarWith(session(30)).jar, fetchImpl, { mayRefresh: false })).status).toBe('signed-in');
    expect(await read(jarWith(session(-10)).jar, fetchImpl, { mayRefresh: false })).toEqual({ status: 'unavailable' });
    expect(asked.filter((p) => p.endsWith('/token'))).toEqual([]);
  });
});

test.describe('a sign-out is final', () => {
  const [ONE, TWO] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  /** A browser: keeps cookies, and `late` puts back what an earlier request had been given. */
  function browser() {
    const cookies = new Map<string, string>();
    const jar: CookieJar = {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll: (all) => { for (const c of all) if (c.options.maxAge === 0) cookies.delete(c.name); else cookies.set(c.name, c.value); },
    };
    const late = (id: string, parts = 1, ttl = 3600) => {
      const value = `base64-${b64(session(ttl, { session_id: id }))}`;
      if (parts === 1) cookies.set(COOKIE, value);
      else for (let i = 0, size = Math.ceil(value.length / parts); i < parts; i++) cookies.set(`${COOKIE}.${i}`, value.slice(i * size, (i + 1) * size));
    };
    return { cookies, jar, late, sessionCookies: () => [...cookies.keys()].filter(isSessionCookie) };
  }

  const answers: [string, Answer][] = [
    ['works', () => new Response(null, { status: 204 })],
    ['is refused', refusal(403, 'session_not_found')],
    ['fails', refusal(500, 'unexpected_failure')],
    ['loses the connection', () => Promise.reject(new TypeError('fetch failed'))],
    ['never answers', () => new Promise<Response>(() => {})],
  ];
  for (const [name, answer] of answers) {
    for (const ttl of [3600, -10]) {
      test(`Auth ${name}, ${ttl > 0 ? 'valid' : 'expired'} token: the session ends here and a late cookie stays without effect`, async () => {
        const { cookies, jar, late, sessionCookies } = browser();
        late(ONE, 1, ttl);
        await endSession(jar, { env: SUPABASE, fetch: fakeAuth(answer).fetchImpl, timeoutMs: 300 });
        expect(sessionCookies()).toEqual([]);
        expect(cookies.get(SIGNED_OUT_COOKIE)).toBe(ONE);
        for (const parts of [1, 3]) {
          late(ONE, parts);
          const { asked, fetchImpl } = fakeAuth(refusal(500));
          expect(await read(jar, fetchImpl)).toEqual({ status: 'guest' }); // not "unavailable" either
          expect(asked).toEqual([]);
          expect(sessionCookies()).toEqual([]);
        }
        late(TWO); // a new sign-in
        expect((await read(jar, fakeAuth(refusal(500)).fetchImpl)).status).toBe('signed-in');
        expect(sessionCookies()).toEqual([COOKIE]);
      });
    }
  }

  test('even an error before Auth is asked does not stop it', async () => {
    const { cookies, jar, late, sessionCookies } = browser();
    late(ONE);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    try {
      await endSession(jar, { env: SUPABASE });
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    }
    expect(sessionCookies()).toEqual([]);
    expect(cookies.get(SIGNED_OUT_COOKIE)).toBe(ONE);
  });

  test('several sign-outs are remembered; a strange value blocks nobody', async () => {
    expect(withSignedOutSession(withSignedOutSession(undefined, ONE), TWO)).toBe(`${ONE}.${TWO}`);
    expect(withSignedOutSession(`${ONE}.${TWO}`, ONE)).toBe(`${TWO}.${ONE}`);
    let many: string | undefined;
    for (let i = 0; i < 30; i++) many = withSignedOutSession(many, crypto.randomUUID());
    expect(signedOutSessions(many)).toHaveLength(10);
    for (const value of ['', '.', 'x', '*', 'null', `${ONE}x`]) {
      const { cookies, jar, late } = browser();
      late(ONE);
      cookies.set(SIGNED_OUT_COOKIE, value);
      expect((await read(jar, fakeAuth(refusal(500)).fetchImpl)).status, value).toBe('signed-in');
    }
  });

  test('it holds no token, is hidden from scripts and outlives the session cookie', async () => {
    expect(signedOutCookieOptions(SUPABASE)).toEqual({ path: '/', httpOnly: true, sameSite: 'lax', secure: false }); // both end with the browser session
    const env = { RESTO_AUTH_SESSION_HOURS: '24' };
    expect(signedOutCookieOptions(env)).toMatchObject({ httpOnly: true, secure: true });
    expect(signedOutCookieOptions(env).maxAge).toBeGreaterThan(sessionCookieMaxAge(env)!);
    expect(isSessionCookie(SIGNED_OUT_COOKIE)).toBe(false);
  });
});
