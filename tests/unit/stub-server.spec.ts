import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { APP_PORT, STUB_ANON_KEY, STUB_DIST_DIR, STUB_PORT, STUB_URL } from '../e2e-supabase/config.mjs';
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
