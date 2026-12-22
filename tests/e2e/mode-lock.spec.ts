import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// Build mode lock on the real demo build (.next): it must not run in Supabase mode. The opposite direction is in
// tests/e2e-supabase/mode-lock.spec.ts. No backend is involved: the Supabase address is a closed loopback port.
const DIST = path.join(process.cwd(), '.next');
const FAKE_KEY = 'fake-anon-key-for-mode-lock';
const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(RESTO_|SUPABASE_|NEXT_PUBLIC_SUPABASE_)/.test(key)));
const BASE = { ...clean, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9', NEXT_PUBLIC_SUPABASE_ANON_KEY: FAKE_KEY };
// Every RESTO_* value is explicit, so a local .env.local cannot change what is tested.
const DEMO = { ...BASE, RESTO_DATA_SOURCE: 'demo', RESTO_ENVIRONMENT: 'production', RESTO_SUPABASE_PRODUCTION_ENABLED: 'false' };
const SUPABASE = { ...DEMO, RESTO_DATA_SOURCE: 'supabase', RESTO_ENVIRONMENT: 'development' };
type Env = Record<string, string | undefined>;

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** HTTP status of one request, or null when nobody answers. */
const status = (port: number, url = '/') =>
  new Promise<number | null>((resolve) => {
    http.get({ host: '127.0.0.1', port, path: url, agent: false }, (res) => { res.resume(); resolve(res.statusCode ?? 0); }).on('error', () => resolve(null));
  });

/** Runs `next start` and keeps asking for pages until it exits or answers. */
async function start(env: Env) {
  const port = await freePort();
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
  let answer: number | null = null;
  try {
    const deadline = Date.now() + 30_000;
    while (child.exitCode === null && answer === null && Date.now() < deadline) {
      answer = await status(port);
      await new Promise((r) => setTimeout(r, 10));
    }
    const exitCode = child.exitCode;
    if (exitCode !== null) await closed; // all output has arrived
    return { exitCode, answer, output, after: exitCode === null ? null : await status(port) };
  } finally {
    if (child.exitCode === null) { child.kill('SIGKILL'); await closed; }
  }
}

/** Next.js opens the port before it runs any app code, so what counts is that no request is ever answered. */
async function expectRefused(env: Env, reason: string) {
  const run = await start(env);
  expect(run.exitCode, run.output).toBe(1);
  expect(run.answer).toBeNull();
  expect(run.after).toBeNull();
  expect(run.output).toContain(reason);
  expect(run.output).not.toContain('Ready in');
  expect(run.output).not.toContain(FAKE_KEY);
}

/** Runs the compiled middleware by itself in Next's own sandbox, the way a host runs it in front of a CDN cache. */
async function middleware(env: Env) {
  const script = `
    const path = require('node:path'); const dist = ${JSON.stringify(DIST)};
    const entry = require(path.join(dist, 'server/middleware-manifest.json')).middleware['/'];
    require('next/dist/server/node-environment');
    require('next/dist/server/web/sandbox').run({
      distDir: dist, name: entry.name, paths: entry.files.map((f) => path.join(dist, f)), useCache: false, onWarning() {},
      edgeFunctionEntry: { env: entry.env, wasm: entry.wasm, assets: entry.assets },
      request: { url: 'http://127.0.0.1/feed', method: 'GET', headers: {}, nextConfig: {}, page: {}, signal: new AbortController().signal },
    }).then((r) => console.log('PASSED ' + r.response.status + ' ' + r.response.headers.get('x-middleware-next')), (e) => console.log('FAILED ' + e.message)).then(() => process.exit(0));`;
  const child = spawn(process.execPath, ['-e', script], { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  await new Promise((resolve) => child.once('close', resolve));
  return output;
}

const files = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());

test.describe('demo build', () => {
  test.skip(!!process.env.RESTO_E2E_BASE_URL, 'tests the local build, not a server started elsewhere');

  test('refuses to start in Supabase mode: exit code 1 and not one request answered', async () => {
    await expectRefused(SUPABASE, 'this build is made for "demo" data, but the runtime settings select "supabase"');
    await expectRefused({ ...SUPABASE, RESTO_ENVIRONMENT: 'production', RESTO_SUPABASE_PRODUCTION_ENABLED: 'true' }, 'select "supabase"');
  });

  test('a marker variable set at runtime does not open the lock', async () => {
    await expectRefused({ ...SUPABASE, RESTO_BUILD_DATA_SOURCE: 'supabase' }, 'made for "demo" data');
  });

  test('still starts when Supabase is asked for but not allowed: the app stays on demo data, as before', async () => {
    const run = await start({ ...SUPABASE, RESTO_ENVIRONMENT: 'production' });
    expect(run.answer, run.output).toBe(200);
  });

  test('the middleware makes the same check by itself', async () => {
    expect(await middleware(DEMO)).toContain('PASSED 200 1');
    expect(await middleware(SUPABASE)).toMatch(/FAILED .*made for "demo" data, but the runtime settings select "supabase"/);
  });

  test('the lock is in the server and middleware code, and never in the files sent to browsers', () => {
    const lock = /RESTO_BUILD_DATA_SOURCE|Refusing to run|data source marker/;
    for (const f of ['server/instrumentation.js', 'server/edge-instrumentation.js']) expect(fs.readFileSync(path.join(DIST, f), 'utf8'), f).toMatch(lock);
    const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'server/middleware-manifest.json'), 'utf8')) as { middleware: Record<string, { files: string[] }> };
    expect(manifest.middleware['/'].files).toContain('server/edge-instrumentation.js');
    const browserFiles = files(path.join(DIST, 'static'));
    expect(browserFiles.length).toBeGreaterThan(10);
    expect(browserFiles.filter((f) => lock.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
});
