import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import {
  LIVE_APP_PORT, LIVE_DIST_DIR, PINNED_REFS, READABLE_TABLES,
  assertLiveAllowed, assertReadOnlyRequest, buildLiveEnv, checkLiveEnv, createReadOnlyFetch, effectiveEnv, hashRef, verifyFingerprint,
  type Env,
} from '../e2e-live/live-guard.mjs';

// Dry-run tests of the live guard. Every ref and key is invented and no request leaves the process.
const ROOT = path.resolve(__dirname, '../..');
const GUARD = path.join(ROOT, 'tests/e2e-live/live-guard.mjs');
const DEV = 'devdevdevdevdevdevde';
const PROD = 'prodprodprodprodprod';
const OTHER = 'otherotherotherother';
const PINS = { development: hashRef(DEV), production: hashRef(PROD) };

const jwt = (claims: object) => [{ alg: 'HS256', typ: 'JWT' }, claims].map((p) => Buffer.from(JSON.stringify(p)).toString('base64url')).join('.') + '.fakesignature';
const ANON = jwt({ role: 'anon', ref: DEV });
const GOOD: Env = {
  PATH: '/usr/bin',
  RESTO_E2E_SUPABASE_LIVE: '1',
  RESTO_ENVIRONMENT: 'development',
  RESTO_DATA_SOURCE: 'supabase',
  RESTO_E2E_DEV_PROJECT_REF: DEV,
  RESTO_E2E_FORBIDDEN_PROJECT_REFS: PROD,
  NEXT_PUBLIC_SUPABASE_URL: `https://${DEV}.supabase.co`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON,
};
const reasons = (change: Env) => checkLiveEnv({ ...GOOD, ...change }, PINS).reasons.join('\n');

test.describe('live guard: allowed', () => {
  test('the exact Development setup passes, with either kind of public key', () => {
    expect(checkLiveEnv(GOOD, PINS)).toEqual({ ok: true, reasons: [], target: { url: GOOD.NEXT_PUBLIC_SUPABASE_URL, anonKey: ANON } });
    expect(reasons({ NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_fake_value' })).toBe('');
  });

  test('more forbidden projects may be listed, and a blank service-role line (as in .env.example) is fine', () => {
    expect(reasons({ RESTO_E2E_FORBIDDEN_PROJECT_REFS: ` ${OTHER} , ${PROD} ` })).toBe('');
    expect(reasons({ SUPABASE_SERVICE_ROLE_KEY: '' })).toBe('');
  });
});

test.describe('live guard: refused', () => {
  const url = (value: string) => ({ NEXT_PUBLIC_SUPABASE_URL: value });
  const key = (value: string) => ({ NEXT_PUBLIC_SUPABASE_ANON_KEY: value });
  const cases: [string, Env, RegExp][] = [
    // Missing variables, one by one.
    ...Object.keys(GOOD).filter((k) => k !== 'PATH').flatMap((k): [string, Env, RegExp][] => [
      [`${k} missing`, { [k]: undefined }, new RegExp(k)],
      [`${k} empty`, { [k]: '' }, new RegExp(k)],
    ]),
    // Wrong environment.
    ['opt-in is "true", not 1', { RESTO_E2E_SUPABASE_LIVE: 'true' }, /explicit opt-in/],
    ['environment production', { RESTO_ENVIRONMENT: 'production' }, /RESTO_ENVIRONMENT/],
    ['environment staging', { RESTO_ENVIRONMENT: 'staging' }, /RESTO_ENVIRONMENT/],
    ['demo data source', { RESTO_DATA_SOURCE: 'demo' }, /RESTO_DATA_SOURCE/],
    ['production data switch', { RESTO_SUPABASE_PRODUCTION_ENABLED: 'true' }, /PRODUCTION_ENABLED/],
    // Wrong project.
    ['another project as Development', { RESTO_E2E_DEV_PROJECT_REF: OTHER, ...url(`https://${OTHER}.supabase.co`), ...key(jwt({ role: 'anon', ref: OTHER })) }, /not the RESTO Development project/],
    ['malformed ref', { RESTO_E2E_DEV_PROJECT_REF: 'short' }, /not a project ref/],
    ['URL of another project', url(`https://${OTHER}.supabase.co`), /not exactly the Development project URL/],
    ...[
      `http://${DEV}.supabase.co`, `https://${DEV}.supabase.co/`, `https://${DEV}.supabase.co:8443`, `https://${DEV}.supabase.co.evil.example`,
      `https://${DEV}.supabase.co@evil.example`, `https://evil.example/${DEV}.supabase.co`, `https://${DEV}.supabase.in`, ` https://${DEV}.supabase.co`,
      `https://${DEV.toUpperCase()}.supabase.co`, 'http://127.0.0.1:3291',
    ].map((v): [string, Env, RegExp] => [`look-alike URL "${v}"`, url(v), /not exactly the Development project URL/]),
    ['key of another project', key(jwt({ role: 'anon', ref: OTHER })), /belongs to another project/],
    // Production, wherever it shows up.
    ['Production in every variable', { RESTO_E2E_DEV_PROJECT_REF: PROD, ...url(`https://${PROD}.supabase.co`), ...key(jwt({ role: 'anon', ref: PROD })) }, /not the RESTO Development project/],
    ['Production and Development swapped', { RESTO_E2E_DEV_PROJECT_REF: PROD, RESTO_E2E_FORBIDDEN_PROJECT_REFS: DEV, ...url(`https://${PROD}.supabase.co`), ...key(jwt({ role: 'anon', ref: PROD })) }, /does not name the Production project/],
    ['Production URL', url(`https://${PROD}.supabase.co`), /NEXT_PUBLIC_SUPABASE_URL refers to a forbidden project/],
    ['Production URL, upper case', url(`https://${PROD.toUpperCase()}.supabase.co`), /refers to a forbidden project/],
    ['Production key', key(jwt({ role: 'anon', ref: PROD })), /refers to a forbidden project/],
    ['Production in an unrelated variable', { DATABASE_URL: `postgres://postgres.${PROD}:x@db.example/postgres` }, /DATABASE_URL refers to a forbidden project/],
    ['Production left off the forbidden list', { RESTO_E2E_FORBIDDEN_PROJECT_REFS: OTHER }, /does not name the Production project/],
    ['Production off the list AND used as URL', { RESTO_E2E_FORBIDDEN_PROJECT_REFS: OTHER, ...url(`https://${PROD}.supabase.co`) }, /NEXT_PUBLIC_SUPABASE_URL refers to a forbidden project/],
    ['Development also forbidden', { RESTO_E2E_FORBIDDEN_PROJECT_REFS: `${PROD},${DEV}` }, /also on the forbidden list/],
    ['junk on the forbidden list', { RESTO_E2E_FORBIDDEN_PROJECT_REFS: `${PROD},nope` }, /not a project ref/],
    // Privileged keys, wherever they show up.
    ['service-role variable', { SUPABASE_SERVICE_ROLE_KEY: 'anything' }, /SUPABASE_SERVICE_ROLE_KEY must not be set/],
    ['service-role variable, other name', { MY_SERVICE_ROLE: 'anything' }, /MY_SERVICE_ROLE must not be set/],
    ['service-role key as the anon key', key(jwt({ role: 'service_role', ref: DEV })), /not an anon key/],
    ['service-role key in an unrelated variable', { SOME_TOKEN: jwt({ role: 'service_role', ref: DEV }) }, /SOME_TOKEN holds a service-role key/],
    ['new-style secret key as the anon key', key('sb_secret_fake_value'), /holds a Supabase secret key/],
    ['new-style secret key in an unrelated variable', { SOME_TOKEN: 'sb_secret_fake_value' }, /SOME_TOKEN holds a Supabase secret key/],
    ['signed-in user token as the anon key', key(jwt({ role: 'authenticated', ref: DEV })), /not an anon key/],
    ['unrecognised key', key('hello'), /not a recognised public key/],
    ['management token', { SUPABASE_ACCESS_TOKEN: 'x' }, /SUPABASE_ACCESS_TOKEN must not be set/],
  ];
  for (const [name, change, expected] of cases) {
    test(name, () => {
      const result = checkLiveEnv({ ...GOOD, ...change }, PINS);
      expect(result.ok).toBe(false);
      expect(result.target).toBeNull();
      expect(result.reasons.join('\n')).toMatch(expected);
      // Reasons never repeat a value.
      for (const value of [DEV, PROD, OTHER, 'fakesignature', '_fake_value', 'supabase.co']) expect(result.reasons.join('\n').toLowerCase()).not.toContain(value);
      expect(() => assertLiveAllowed({ ...GOOD, ...change }, PINS)).toThrow(/^Live suite refused/);
      expect(() => buildLiveEnv({ ...GOOD, ...change }, GUARD, PINS)).toThrow(/^Live suite refused/);
    });
  }

  test('an empty environment reports every problem at once', () => {
    expect(checkLiveEnv({}, PINS).reasons.length).toBeGreaterThanOrEqual(7);
  });

  test('the invented refs are refused by the pins used in real runs, which are two different SHA-256 hashes', () => {
    expect(checkLiveEnv(GOOD).ok).toBe(false);
    expect(PINNED_REFS.development).toMatch(/^[0-9a-f]{64}$/);
    expect(PINNED_REFS.production).toMatch(/^[0-9a-f]{64}$/);
    expect(PINNED_REFS.development).not.toBe(PINNED_REFS.production);
    expect(Object.isFrozen(PINNED_REFS)).toBe(true);
  });
});

test.describe('live guard: read-only', () => {
  const ORIGIN = `https://${DEV}.supabase.co`;
  const TABLE = `${ORIGIN}/rest/v1/restaurants?select=slug`;

  test('only GET and HEAD of the catalogue tables get through; the request is sent without following redirects', async () => {
    const sent: (RequestInit | undefined)[] = [];
    const read = createReadOnlyFetch(async (_input, init) => { sent.push(init); return new Response('[]'); }, ORIGIN);
    for (const table of READABLE_TABLES) await read(`${ORIGIN}/rest/v1/${table}?select=slug`);
    await read(TABLE, { method: 'HEAD' });
    await read(new Request(TABLE));
    expect(sent).toHaveLength(READABLE_TABLES.length + 2);
    expect(sent.every((i) => i?.redirect === 'error')).toBe(true);
  });

  test('INSERT, UPDATE, UPSERT and DELETE requests, RPC and every other endpoint or host are blocked before sending', async () => {
    let sent = 0;
    const read = createReadOnlyFetch(async () => { sent += 1; return new Response('[]'); }, ORIGIN);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'post', 'delete']) {
      await expect(read(TABLE, { method }), method).rejects.toThrow(/read-only/);
    }
    await expect(read(new Request(TABLE, { method: 'POST', body: '{}' }))).rejects.toThrow(/read-only/);
    for (const target of ['/rest/v1/rpc/do_something', '/rest/v1/profiles', '/rest/v1/', '/auth/v1/user', '/storage/v1/object/x', '/functions/v1/x', '/graphql/v1', '/rest/v1/restaurants/../rpc/x']) {
      await expect(read(`${ORIGIN}${target}`), target).rejects.toThrow(/outside the readable/);
    }
    for (const host of [`https://${PROD}.supabase.co`, `http://${DEV}.supabase.co`, `${ORIGIN}.evil.example`, `https://user:x@${DEV}.supabase.co`]) {
      expect(() => assertReadOnlyRequest(`${host}/rest/v1/restaurants`, 'GET', ORIGIN), host).toThrow(/unexpected host/);
    }
    expect(sent).toBe(0);
  });
});

// The server lock, started the way next build / next start get it: the environment from buildLiveEnv, whose NODE_OPTIONS
// preloads the guard. The guard accepts only the real Development ref, which must not be written here, so the child loads
// a temporary copy of the guard in which nothing but the two pinned hashes is replaced.
// No network: a spy loaded before the guard takes the place of the real connect and send, and notes what gets that far.
test.describe('live guard: server network lock', () => {
  const HOST = `${DEV}.supabase.co`;
  const READ_URL = `https://${HOST}/rest/v1/cities?select=slug`;
  /** Every attempt aims at the very host that fetch may read, so only the way of connecting makes the difference. */
  const ATTEMPTS: Record<string, [string, RegExp | null]> = {
    'allowed read': [`fetch('${READ_URL}')`, null],
    'fetch POST': [`fetch('${READ_URL}', { method: 'POST' })`, /read-only/],
    'fetch to another host': [`fetch('https://${OTHER}.supabase.co/rest/v1/cities')`, /unexpected host/],
    'http.request': [`quiet(http.request('http://${HOST}/x', { method: 'POST' })).end()`, /direct network connection/],
    'http.get': [`quiet(http.get('http://${HOST}/x'))`, /direct network connection/],
    'https.request': [`quiet(https.request('${READ_URL}', { method: 'POST' })).end()`, /direct network connection/],
    'https.request with its own agent': [`quiet(https.request('${READ_URL}', { agent: new https.Agent({ keepAlive: true }) })).end()`, /direct network connection/],
    'http2.connect': [`quiet(http2.connect('https://${HOST}'))`, /direct network connection/],
    'net.connect': [`quiet(net.connect(443, '${HOST}'))`, /direct network connection/],
    'new net.Socket': [`quiet(new net.Socket()).connect({ port: 443, host: '${HOST}' })`, /direct network connection/],
    'tls.connect': [`quiet(tls.connect(443, '${HOST}'))`, /direct network connection/],
    WebSocket: [`new WebSocket('wss://${HOST}/realtime/v1/websocket').onerror = () => {}`, /A WebSocket was blocked/],
    'worker_threads (require)': [`thread(require('worker_threads').Worker)`, /worker thread was blocked/],
    'worker_threads (import)': [`import('node:worker_threads').then((m) => thread(m.Worker))`, /worker thread was blocked/],
    UDP: [`dgram.createSocket('udp4').send('x', 443, '${HOST}')`, /UDP message was blocked/],
  };
  const SPY = `
    import dgram from 'node:dgram';
    import net from 'node:net';
    globalThis.reached = [];
    net.Socket.prototype.connect = function (...args) {
      const first = Array.isArray(args[0]) ? args[0][0] : args[0];
      globalThis.reached.push(typeof first === 'object' ? first.host + ':' + first.port : args[1] + ':' + first);
      process.nextTick(() => this.destroy(new Error('stopped by the spy')));
      return this;
    };
    dgram.Socket.prototype.send = () => { globalThis.reached.push('UDP'); };`;
  const SCRIPT = `
    const [http, https, http2, net, tls, dgram] = ['http', 'https', 'http2', 'net', 'tls', 'dgram'].map((m) => require(m));
    const quiet = (emitter) => emitter.on('error', () => {});
    const thread = (Worker) => new Promise((done) => new Worker('', { eval: true }).on('exit', () => { reached.push('thread'); done(); }));
    (async () => {
      const out = {};
      for (const [name, run] of Object.entries({ ${Object.entries(ATTEMPTS).map(([name, [code]]) => `${JSON.stringify(name)}: async () => { await (${code}); }`).join(',\n')} })) {
        reached.length = 0;
        const refused = await run().then(() => null, (e) => (e.name === 'LiveGuardError' ? e.message : null));
        await new Promise((r) => setTimeout(r, 30));
        out[name] = { refused, reached: [...reached] };
      }
      console.log(JSON.stringify(out));
      process.exit(0);
    })();`;

  type Outcome = Record<string, { refused: string | null; reached: string[] }>;
  function runAttempts(lock: boolean): Outcome {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-guard-'));
    try {
      const source = fs.readFileSync(GUARD, 'utf8');
      const copy = source.replace(PINNED_REFS.development, PINS.development).replace(PINNED_REFS.production, PINS.production);
      expect(copy).not.toContain(PINNED_REFS.development);
      expect(copy).not.toContain(PINNED_REFS.production);
      const guard = path.join(dir, 'live-guard.mjs');
      const spy = path.join(dir, 'spy.mjs');
      fs.writeFileSync(guard, copy);
      fs.writeFileSync(spy, SPY);
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
      const env = buildLiveEnv({ ...GOOD, PATH: process.env.PATH }, guard, PINS);
      env.NODE_OPTIONS = `--import=${pathToFileURL(spy).href} ${lock ? env.NODE_OPTIONS : ''}`;
      const result = spawnSync(process.execPath, ['-e', SCRIPT], { encoding: 'utf8', env: env as NodeJS.ProcessEnv, timeout: 20_000 });
      expect(result.stderr).not.toMatch(/Error/);
      return JSON.parse(result.stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  test('control: without the preload every one of these attempts gets through', () => {
    const results = runAttempts(false);
    expect(Object.keys(results)).toEqual(Object.keys(ATTEMPTS));
    for (const [name, { refused, reached }] of Object.entries(results)) {
      expect(refused, name).toBeNull();
      expect(reached, name).not.toEqual([]);
    }
  });

  test('preloaded: only the allowed read gets out; http, https, http2, net, tls, WebSocket, threads and UDP are refused by name', () => {
    const results = runAttempts(true);
    for (const [name, [, reason]] of Object.entries(ATTEMPTS)) {
      const { refused, reached } = results[name];
      if (reason) {
        expect(refused, name).toMatch(reason);
        expect(reached, name).toEqual([]);
      } else {
        expect(refused, name).toBeNull();
        expect(reached, name).toEqual([`${HOST}:443`]);
      }
    }
  });

  test('preloaded for a project that is not Development, the process stops before any code runs', () => {
    const env = buildLiveEnv({ ...GOOD, PATH: process.env.PATH }, GUARD, PINS); // the real guard with its real pins
    const result = spawnSync(process.execPath, ['-e', 'console.log("ran")'], { encoding: 'utf8', env: env as NodeJS.ProcessEnv, timeout: 20_000 });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Live suite refused');
  });

  test('a real redirect answer is refused and not followed', async () => {
    const asked: string[] = [];
    const server = http.createServer((req, res) => { asked.push(req.url ?? ''); res.writeHead(302, { location: '/elsewhere' }).end(); });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      await expect(createReadOnlyFetch(fetch, origin)(`${origin}/rest/v1/cities`)).rejects.toThrow();
      expect(asked).toEqual(['/rest/v1/cities']);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

test.describe('live guard: data fingerprint', () => {
  const target = { url: `https://${DEV}.supabase.co`, anonKey: ANON };
  const demo = { is_demo: true, city: { slug: 'parnu-demo', is_demo: true } };
  const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

  test('one GET with the anon key; a fully demo catalogue passes', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    await expect(verifyFingerprint(target, async (url, init) => { calls.push({ url: String(url), init }); return new Response(JSON.stringify([demo, demo])); })).resolves.toEqual({ restaurants: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.method ?? 'GET').toBe('GET');
    expect(calls[0].url).not.toMatch(/_seed|select=\*/);
  });

  const bad: [string, unknown, number, RegExp][] = [
    ['one real restaurant among demo data', [demo, { ...demo, is_demo: false }], 200, /not demo data/],
    ['is_demo missing', [{ city: demo.city }], 200, /not demo data/],
    ['is_demo is the text "true"', [{ ...demo, is_demo: 'true' }], 200, /not demo data/],
    ['a real city', [{ is_demo: true, city: { slug: 'parnu-demo', is_demo: false } }], 200, /not demo data/],
    ['city hidden', [demo, { is_demo: true, city: null }], 200, /not demo data/],
    ['demo city missing', [{ is_demo: true, city: { slug: 'elsewhere', is_demo: true } }], 200, /demo city is missing/],
    ['nothing visible', [], 200, /no restaurants/],
    ['not a list', { message: 'x' }, 200, /no restaurants/],
    ['too many rows to verify', Array.from({ length: 1000 }, () => demo), 200, /Too many/],
    ['HTTP 401', { message: 'secret detail' }, 401, /HTTP 401/],
  ];
  for (const [name, body, status, expected] of bad) {
    test(`refused: ${name}`, async () => {
      await expect(verifyFingerprint(target, answer(body, status))).rejects.toThrow(expected);
    });
  }

  test('refused: network error, without repeating its text', async () => {
    const error = await verifyFingerprint(target, async () => { throw new Error(`connect ${target.url}`); }).catch((e: Error) => e);
    expect(String(error)).toMatch(/fingerprint read failed/);
    expect(String(error)).not.toContain(DEV);
  });
});

test.describe('live guard: environment of the app', () => {
  test('only the checked values and a clean environment reach next build / next start', () => {
    const env = buildLiveEnv({ ...GOOD, HOME: '/home/x', RESTO_DIST_DIR: '.next', PGPASSWORD: 'drop-me', NEXT_PUBLIC_OTHER: 'drop-me', NODE_OPTIONS: '--require drop-me' }, GUARD, PINS);
    expect(env).toMatchObject({ HOME: '/home/x', RESTO_DIST_DIR: LIVE_DIST_DIR, RESTO_DATA_SOURCE: 'supabase', NEXT_PUBLIC_SUPABASE_URL: GOOD.NEXT_PUBLIC_SUPABASE_URL });
    expect(env.NODE_OPTIONS).toMatch(/^--import=file:.*live-guard\.mjs$/);
    expect(JSON.stringify(env)).not.toContain('drop-me');
  });

  test('.env files count too: a service-role key in .env.local is refused, and process.env is left alone', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-guard-'));
    try {
      fs.writeFileSync(path.join(dir, '.env.local'), 'SUPABASE_SERVICE_ROLE_KEY=from-file\nRESTO_ENVIRONMENT=production\n');
      const before = { ...process.env };
      const env = effectiveEnv(dir, GOOD);
      expect(process.env).toEqual(before);
      expect(env.RESTO_ENVIRONMENT).toBe('development'); // a shell value wins over the file, as in Next
      expect(checkLiveEnv(env, PINS).reasons).toEqual(['SUPABASE_SERVICE_ROLE_KEY must not be set.']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

test.describe('live guard: entry points refuse before doing anything', () => {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RESTO_|SUPABASE_|NEXT_PUBLIC_|TEST_|PLAYWRIGHT|PW_)/.test(k)));
  // The invented project fails the real pins, so none of these can get past the first step.
  const run = (args: string[], env: Env) => spawnSync(process.execPath, args, { cwd: ROOT, env: { ...clean, ...env } as NodeJS.ProcessEnv, encoding: 'utf8', timeout: 25_000 });
  const PLAYWRIGHT = path.join(ROOT, 'node_modules/@playwright/test/cli.js');

  for (const [name, env] of [['nothing set', {}], ['a project that is not Development', GOOD]] as [string, Env][]) {
    for (const [entry, args] of [['check', [GUARD, 'check']], ['serve', [GUARD, 'serve']], ['Playwright', [PLAYWRIGHT, 'test', '-c', 'playwright.supabase-live.config.ts']]] as [string, string[]][]) {
      test(`${entry}: ${name}`, () => {
        const result = run(args, env);
        const output = result.stdout + result.stderr;
        expect(result.status).toBe(1);
        expect(output).toContain('Live suite refused');
        expect(output).not.toMatch(/Creating an optimized|Running \d+ test|fingerprint read/);
        for (const value of [DEV, PROD, 'fakesignature']) expect(output).not.toContain(value);
        expect(fs.existsSync(path.join(ROOT, LIVE_DIST_DIR))).toBe(false);
      });
    }
  }

  test('the config checks before defineConfig, never reuses a server, and has its own port and folder', () => {
    const config = fs.readFileSync(path.join(ROOT, 'playwright.supabase-live.config.ts'), 'utf8');
    expect(config.indexOf('assertLiveAllowed(effectiveEnv());')).toBeGreaterThan(-1);
    expect(config.indexOf('assertLiveAllowed(effectiveEnv());')).toBeLessThan(config.indexOf('defineConfig({'));
    expect(config).toContain('reuseExistingServer: false');
    // The browser is limited to 127.0.0.1 whether or not CHROMIUM_PATH is set.
    expect(config).toContain("'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'");
    expect(config).toContain("'--no-proxy-server'");
    expect(config.match(/LOOPBACK_ONLY/g)).toHaveLength(3);
    expect([3100, 3101, 3291]).not.toContain(LIVE_APP_PORT);
    for (const other of ['playwright.config.ts', 'playwright.supabase.config.ts', 'playwright.unit.config.ts', 'package.json']) {
      expect(fs.readFileSync(path.join(ROOT, other), 'utf8'), other).not.toContain('e2e-live');
    }
  });

  test('no project ref or key is written in the live suite files', () => {
    const files = [...fs.readdirSync(path.join(ROOT, 'tests/e2e-live')).map((f) => `tests/e2e-live/${f}`), 'playwright.supabase-live.config.ts'];
    for (const file of files) {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const words = text.match(/(?<![A-Za-z])[a-z]{20}(?![A-Za-z])/g) ?? [];
      expect(words.filter((w) => Object.values(PINNED_REFS).includes(hashRef(w))), file).toEqual([]);
      expect(text, file).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}|https:\/\/[a-z]{20}\.supabase/);
    }
  });
});
