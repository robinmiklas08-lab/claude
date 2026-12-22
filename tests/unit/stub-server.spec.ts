import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { APP_PORT, APP_URL, STUB_ANON_KEY, STUB_AUTH, STUB_DIST_DIR, STUB_PORT, STUB_URL } from '../e2e-supabase/config.mjs';
import { assertLoopbackStub, assertPortFree, buildStubEnv } from '../e2e-supabase/launcher.mjs';
import { startStubServer, type StubServer } from '../e2e-supabase/stub-server.mjs';

const ROOT = path.resolve(__dirname, '../..');
const KEY_HEADERS = { apikey: STUB_ANON_KEY, authorization: `Bearer ${STUB_ANON_KEY}` };
const RESTAURANT_SELECT = 'id,slug,name,rating_avg,review_count,cuisine:cuisines(name),city:cities!inner(slug),hours:restaurant_hours(weekday,opens)';

let stub: StubServer;
test.beforeEach(async () => { stub = await startStubServer({ port: 0 }); });
test.afterEach(async () => { await stub.close(); });

const get = (path: string, headers: Record<string, string> = KEY_HEADERS) => fetch(`${stub.url}${path}`, { headers });
const log = async () => (await (await get('/__log')).json()) as { hits: Record<string, number>; requests: unknown[]; flags: { reason: string; detail?: string }[] };

test.describe('stub server', () => {
  test('binds to 127.0.0.1 only', async () => {
    expect(stub.address).toBe('127.0.0.1');
    expect(stub.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const source = fs.readFileSync(path.join(ROOT, 'tests/e2e-supabase/stub-server.mjs'), 'utf8');
    expect(source).toContain("const HOST = '127.0.0.1';");
    expect(source.match(/\.listen\(/g)).toHaveLength(1);
    expect(source).toContain('server.listen(port, HOST, resolve)');
    expect(source).not.toMatch(/0\.0\.0\.0|::|process\.env\.(HOST|HOSTNAME)/);
  });

  test('answers like PostgREST: only the selected columns, nested embeds, eq filter, order and limit', async () => {
    const rows = (await (await get(`/rest/v1/restaurants?select=${encodeURIComponent(RESTAURANT_SELECT)}&order=name.asc&limit=2`)).json()) as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0]).sort()).toEqual(['city', 'cuisine', 'hours', 'id', 'name', 'rating_avg', 'review_count', 'slug']);
    expect(rows.map((r) => r.name)).toEqual([...rows.map((r) => r.name as string)].sort());
    expect(Object.keys((rows[0].hours as object[])[0]).sort()).toEqual(['opens', 'weekday']);
    const one = (await (await get('/rest/v1/cities?select=slug,name&slug=eq.parnu-demo&limit=1')).json()) as unknown[];
    expect(one).toEqual([{ slug: 'parnu-demo', name: 'Pärnu (demo)' }]);
    expect((await log()).flags).toEqual([]);
  });

  test('flags a seed column in the select', async () => {
    await get('/rest/v1/restaurants?select=id,rating_seed');
    await get('/rest/v1/dishes?select=id,review_count_seed');
    await get('/rest/v1/restaurants?select=id&rating_seed=gt.4');
    const reasons = (await log()).flags.map((f) => f.reason);
    expect(reasons).toEqual(['seed-column-requested', 'seed-column-requested', 'seed-column-requested']);
  });

  test('flags select=* in every spelling, and a leaked row is returned in full so a page would show it', async () => {
    await get('/rest/v1/cities?select=*');
    await get('/rest/v1/cities?select=slug,*');
    await get('/rest/v1/cities');
    const flags = (await log()).flags;
    expect(flags.filter((f) => f.reason === 'select-star')).toHaveLength(2);
    const leaked = (await (await get('/rest/v1/restaurants?select=*&limit=1')).json()) as Record<string, unknown>[];
    expect(leaked[0].rating_seed).toBe(4.9);
  });

  test('flags writes, unknown tables and any key other than the fake one, without recording the key', async () => {
    await fetch(`${stub.url}/rest/v1/restaurants?select=id`, { method: 'POST', headers: KEY_HEADERS, body: '{}' });
    await get('/rest/v1/profiles?select=id');
    await get('/rest/v1/cities?select=slug', { apikey: 'some-other-key-value', authorization: 'Bearer some-other-key-value' });
    await get('/rest/v1/cities?select=slug', {});
    const result = await log();
    expect(result.flags.map((f) => f.reason)).toEqual(['non-read-method', 'unknown-table', 'unexpected-credential', 'unexpected-credential']);
    expect(JSON.stringify(result)).not.toContain('some-other-key-value');
  });

  test('control endpoints are not counted as data requests; reset clears everything', async () => {
    await get('/__health');
    await get('/__control?table=cities&mode=empty');
    await get('/rest/v1/cities?select=slug');
    let result = await log();
    expect(result.hits).toEqual({ cities: 1 });
    expect(result.requests).toHaveLength(1);
    await get('/__reset');
    result = await log();
    expect(result).toEqual({ hits: {}, requests: [], flags: [] });
    expect(await (await get('/rest/v1/cities?select=slug')).json()).toHaveLength(2); // mode cleared too
  });

  test('modes: empty, status, flaky (first request only), slow, drop', async () => {
    await get('/__control?table=cities&mode=empty');
    expect(await (await get('/rest/v1/cities?select=slug')).json()).toEqual([]);
    await get('/__control?table=cities&mode=status&status=500');
    expect((await get('/rest/v1/cities?select=slug')).status).toBe(500);
    await get('/__control?table=dishes&mode=flaky');
    expect((await get('/rest/v1/dishes?select=id')).status).toBe(503);
    expect((await get('/rest/v1/dishes?select=id')).status).toBe(200);
    await get('/__control?table=restaurants&mode=slow&ms=150');
    const started = Date.now();
    expect((await get('/rest/v1/restaurants?select=id')).status).toBe(200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
    await get('/__control?table=restaurants&mode=drop');
    await expect(get('/rest/v1/restaurants?select=id')).rejects.toThrow();
    expect((await get('/__control?mode=nonsense')).status).toBe(400);
  });

  test('"*" applies to every table and a table rule wins over it', async () => {
    await get('/__control?table=*&mode=status&status=503');
    expect((await get('/rest/v1/cities?select=slug')).status).toBe(503);
    await get('/__control?table=cities&mode=ok');
    expect((await get('/rest/v1/cities?select=slug')).status).toBe(200);
    expect((await get('/rest/v1/dishes?select=id')).status).toBe(503);
  });

  test('rated=1 gives one restaurant and one dish real-looking ratings; the rest stay unrated', async () => {
    await get('/__control?rated=1');
    const rs = (await (await get('/rest/v1/restaurants?select=slug,rating_avg,review_count')).json()) as { slug: string; rating_avg: number | null; review_count: number }[];
    expect(rs.filter((r) => r.review_count > 0).map((r) => r.slug)).toEqual(['demo-tide-and-timber']);
    await get('/__control?rated=0');
    const off = (await (await get('/rest/v1/restaurants?select=review_count')).json()) as { review_count: number }[];
    expect(off.every((r) => r.review_count === 0)).toBe(true);
  });

  test('fake data only: every row is a demo row and carries the seed trap', async () => {
    const rs = (await (await get('/rest/v1/restaurants?select=*')).json()) as Record<string, unknown>[];
    expect(rs.length).toBeGreaterThan(0);
    for (const r of rs) {
      expect(r.is_demo).toBe(true);
      expect(r.rating_seed).toBe(4.9);
      expect(r.review_count_seed).toBe(312);
    }
  });
});

test.describe('launcher safety', () => {
  test('only the loopback stub is accepted', () => {
    expect(() => assertLoopbackStub(STUB_URL)).not.toThrow();
    for (const bad of ['https://abcdefghijklmnopqrst.supabase.co', 'http://localhost:3291', 'http://0.0.0.0:3291', 'https://127.0.0.1:3291', 'http://192.168.0.5:3291']) {
      expect(() => assertLoopbackStub(bad), bad).toThrow(/loopback stub/);
    }
  });

  test('the child environment drops real values and sets only fake ones', () => {
    const env = buildStubEnv({
      PATH: '/usr/bin',
      HOME: '/home/x',
      RESTO_DATA_SOURCE: 'demo',
      RESTO_E2E_SUPABASE_LIVE: '1',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-value-must-not-pass',
      NEXT_PUBLIC_SUPABASE_URL: 'https://realproject.example',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'real-anon-value-must-not-pass',
    });
    expect(env.PATH).toBe('/usr/bin');
    expect(env.HOME).toBe('/home/x');
    expect(env.RESTO_DATA_SOURCE).toBe('supabase');
    expect(env.RESTO_ENVIRONMENT).toBe('development');
    expect(env.RESTO_DIST_DIR).toBe(STUB_DIST_DIR);
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe(STUB_URL);
    expect(env.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(STUB_ANON_KEY);
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(env.RESTO_E2E_SUPABASE_LIVE).toBeUndefined();
    expect(JSON.stringify(env)).not.toMatch(/must-not-pass|realproject/);
  });

  test('a busy port is reported clearly and a free port passes', async () => {
    await expect(assertPortFree(stub.port)).rejects.toThrow(`Port ${stub.port} is already in use`);
    const free = await startStubServer({ port: 0 });
    const port = free.port;
    await free.close();
    await expect(assertPortFree(port)).resolves.toBeUndefined();
  });

  test('ports are fixed, distinct from the demo suite, and nothing in the suite names a real host', () => {
    expect(new Set([STUB_PORT, APP_PORT, 3100]).size).toBe(3);
    for (const file of fs.readdirSync(path.join(ROOT, 'tests/e2e-supabase'))) {
      const text = fs.readFileSync(path.join(ROOT, 'tests/e2e-supabase', file), 'utf8');
      expect(text, file).not.toMatch(/supabase\.co|supabase\.in|SERVICE_ROLE_KEY\s*[:=]/);
    }
  });

  test('the demo Playwright config pins RESTO_DATA_SOURCE to demo; the stub config does not touch the demo build', () => {
    const demo = fs.readFileSync(path.join(ROOT, 'playwright.config.ts'), 'utf8');
    expect(demo).toContain("env: { RESTO_DATA_SOURCE: 'demo' }");
    const stubConfig = fs.readFileSync(path.join(ROOT, 'playwright.supabase.config.ts'), 'utf8');
    expect(stubConfig).toContain("testDir: './tests/e2e-supabase'");
    expect(stubConfig).toContain('workers: 1');
    expect(stubConfig).toContain('reuseExistingServer: false');
    expect(fs.existsSync(path.join(ROOT, 'playwright.config.ts'))).toBe(true);
  });
});

test.describe('Auth stand-in', () => {
  const post = (path: string, body: object) => fetch(`${stub.url}/auth/v1/${path}`, { method: 'POST', headers: { ...KEY_HEADERS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const authLog = async () => (await (await get('/__authlog')).json()) as { requests: string[]; flags: string[] };

  test('is off by default: a request to Auth is flagged like any unknown request', async () => {
    expect((await post('otp', { email: 'tester@example.test' })).status).toBe(404);
    expect((await log()).flags.map((f) => f.reason)).toContain('unknown-table');
  });

  test('when on, refuses sign-ups and unknown calls loudly, and __reset switches it off', async () => {
    await get('/__auth?enabled=1');
    expect((await post('otp', { email: 'new@example.test', create_user: true })).status).toBe(422);
    await post('signup', {});
    expect((await authLog()).flags).toEqual(['sign-up-allowed', 'unknown POST signup']);
    expect((await log()).flags).toEqual([]);
    await get('/__reset');
    expect(await authLog()).toMatchObject({ requests: [], flags: [] });
    expect((await post('otp', {})).status).toBe(404);
  });

  test.describe('refresh tokens follow the rules of supabase/auth', () => {
    type Session = { access_token: string; refresh_token: string; error_code?: string };
    const start = async () => (await (await get('/__auth?enabled=1&session=60')).json()) as Session;
    const refresh = async (token: string) => (await (await post('token?grant_type=refresh_token', { refresh_token: token })).json()) as Session;

    test('the newest token rotates; parallel requests with one token all get the same next one', async () => {
      const first = await start();
      const answers = await Promise.all([1, 2, 3].map(() => refresh(first.refresh_token)));
      expect(new Set(answers.map((a) => a.refresh_token)).size).toBe(1);
      expect(answers[0].refresh_token).not.toBe(first.refresh_token);
      expect(new Set(answers.map((a) => a.access_token)).size).toBe(3); // each with an access token of its own
    });

    test('one step old: accepted however late, because its answer was probably lost', async () => {
      const first = await start();
      const second = await refresh(first.refresh_token);
      await get('/__auth?age=3600');
      expect((await refresh(first.refresh_token)).refresh_token).toBe(second.refresh_token);
    });

    test('two steps old: accepted within 10 seconds, afterwards the whole session ends', async () => {
      const first = await start();
      const third = await refresh((await refresh(first.refresh_token)).refresh_token);
      await get('/__auth?age=8');
      expect((await refresh(first.refresh_token)).refresh_token).toBe(third.refresh_token);
      await get('/__auth?age=11');
      expect((await refresh(first.refresh_token)).error_code).toBe('refresh_token_already_used');
      expect((await refresh(third.refresh_token)).error_code).toBe('refresh_token_not_found');
    });

    test('"late" rotates at once and only the answer waits; "times" limits it to the next request', async () => {
      const first = await start();
      await get('/__auth?mode=late&only=token&ms=600&times=1');
      const started = Date.now();
      const slow = refresh(first.refresh_token).then((a) => ({ ...a, after: Date.now() - started }));
      await expect.poll(async () => (await authLog()).requests).toContain('POST token');
      const quick = await refresh(first.refresh_token); // one step old already
      expect(Date.now() - started).toBeLessThan(500);
      const late = await slow;
      expect(late.after).toBeGreaterThanOrEqual(590);
      expect(late.refresh_token).toBe(quick.refresh_token);
    });

    test('a sign-out ends the session, but not with an expired access token; the log holds no secrets', async () => {
      const logout = (token: string) => fetch(`${stub.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { ...KEY_HEADERS, authorization: `Bearer ${token}` } });
      const expired = (await (await get('/__auth?enabled=1&session=-5')).json()) as Session;
      expect((await logout(expired.access_token)).status).toBe(403);
      const renewed = await refresh(expired.refresh_token);
      expect((await logout(renewed.access_token)).status).toBe(204);
      expect((await refresh(renewed.refresh_token)).error_code).toBe('refresh_token_not_found');
      expect(JSON.stringify(await authLog())).not.toMatch(/eyJ|stub-refresh|@/);
    });
  });

  test.describe('Google', () => {
    const SECRET = 'a-secret-that-only-the-browser-has-0123456789';
    const back = `${APP_URL}/auth/callback`;
    const authorize = async (secret = SECRET, extra = '', redirect = back) => {
      const challenge = createHash('sha256').update(secret).digest('base64url');
      const res = await fetch(`${stub.url}/auth/v1/authorize?provider=google&code_challenge=${challenge}&code_challenge_method=s256&redirect_to=${encodeURIComponent(redirect)}${extra}`, { redirect: 'manual' });
      return new URL(res.headers.get('location') ?? 'none:');
    };
    const exchange = async (code: string | null, secret = SECRET) => (await (await post('token?grant_type=pkce', { auth_code: code, code_verifier: secret })).json()) as Record<string, string>;

    test('a code works once and only with its secret', async () => {
      await get('/__auth?enabled=1');
      const code = (await authorize()).searchParams.get('code');
      expect((await exchange(code, 'another')).error_code).toBe('bad_code_verifier');
      expect(await exchange(code)).toMatchObject({ provider_token: STUB_AUTH.googleToken, refresh_token: expect.stringContaining('stub-refresh') });
      expect((await exchange(code)).error_code).toBe('flow_state_not_found');
      const late = (await authorize()).searchParams.get('code');
      await get('/__auth?age=301');
      expect((await exchange(late)).error_code).toBe('flow_state_expired');
      expect((await authLog()).flags).toEqual([]);
    });

    test('no account, a cancelled visit, a foreign address to return to and a start without PKCE', async () => {
      await get('/__auth?enabled=1&google=stranger@example.test');
      expect((await authorize()).searchParams.get('error_code')).toBe('signup_disabled');
      await get('/__auth?google=cancel');
      expect((await authorize()).searchParams.get('error')).toBe('access_denied');
      await get(`/__auth?google=${STUB_AUTH.accounts[0]}`);
      const elsewhere = await authorize(SECRET, '', 'https://evil.example/auth/callback');
      expect(elsewhere.origin).toBe(APP_URL);
      await fetch(`${stub.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(back)}`, { redirect: 'manual' });
      expect((await authLog()).flags).toEqual(['redirect-not-allowed', 'google-without-pkce']);
    });
  });
});

test.describe('the profiles table', () => {
  const [ANNA, BEN] = STUB_AUTH.accounts;
  const COLUMNS = 'id,handle,display_name,bio,city_id,hue,city:cities(slug,name)';
  type Issued = { access_token: string };
  const as = async (email: string, ttl = 3600) => ((await (await get(`/__auth?enabled=1&session=${ttl}&as=${email}`)).json()) as Issued).access_token;
  const ask = async (token: string, method = 'GET', body?: object, query = `select=${COLUMNS}`) => {
    const res = await fetch(`${stub.url}/rest/v1/profiles?${query}`, { method, headers: { apikey: STUB_ANON_KEY, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as { code: string; message: string } & Record<string, string>[] };
  };

  test('everybody sees and changes only their own row; guests and changed tokens nothing', async () => {
    const [anna, ben] = [await as(ANNA), await as(BEN)];
    expect((await ask(anna)).body).toEqual([]);
    expect((await ask(anna, 'POST', { handle: ' Anna.K ', display_name: ' Anna ' })).body[0]).toMatchObject({ handle: 'anna.k', display_name: 'Anna', hue: 30, city: null });
    const id = (await ask(anna)).body[0].id;
    expect((await ask(ben)).body).toEqual([]);
    expect((await ask(ben, 'PATCH', { bio: 'x' }, `id=eq.${id}&select=id`)).body).toEqual([]);
    expect((await ask(anna, 'PATCH', { bio: 'Hi' }, `id=eq.${id}&select=bio`)).body).toEqual([{ bio: 'Hi' }]);
    for (const token of [STUB_ANON_KEY, `${anna.slice(0, -4)}AAAA`]) expect(await ask(token)).toMatchObject({ status: 401, body: { code: '42501' } });
    expect((await ask(await as(ANNA, -5))).body.code).toBe('PGRST303');
    expect((await log()).flags).toEqual([]);
  });

  test('refuses what the constraints and the column rights refuse', async () => {
    const [anna, ben] = [await as(ANNA), await as(BEN)];
    const create = async (token: string, handle: string, more = {}) => (await ask(token, 'POST', { handle, display_name: 'X', ...more })).body.message;
    expect(await create(anna, 'ad.min')).toContain('profiles_handle_not_reserved');
    expect(await create(anna, '\u212Aarl')).toContain('profiles_handle_format');
    expect(await create(anna, 'anna', { display_name: '\u200B' })).toContain('profiles_display_name_valid');
    expect(await create(anna, 'anna', { bio: `${'a'.repeat(299)}\r\n` + 'b' })).toContain('profiles_bio_valid');
    expect(await create(anna, 'anna', { city_id: 'nowhere' })).toContain('profiles_city_id_fkey');
    await create(anna, 'anna');
    expect(await create(anna, 'other')).toContain('profiles_auth_user_id_key');
    expect(await create(ben, 'ANNA')).toContain('profiles_handle_key');
    await get(`/__profile?email=${BEN}&account=gone`);
    expect(await create(ben, 'ben')).toContain('profiles_auth_user_id_fkey');
    expect((await log()).flags).toEqual([]);
    expect((await ask(anna, 'PATCH', { handle: 'new' })).status).toBe(403);
    expect((await ask(anna, 'GET', undefined, 'select=auth_user_id')).status).toBe(403);
    expect((await ask(anna, 'DELETE')).status).toBe(403);
    expect((await log()).flags.map((f) => f.reason)).toEqual(['profile-column', 'profile-column', 'profile-method']);
  });

  test('is flagged like any unknown table while sign-in is off', async () => {
    await ask(STUB_ANON_KEY);
    expect((await log()).flags.map((f) => f.reason)).toEqual(['unknown-table']);
  });
});
