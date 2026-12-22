/**
 * Builds and runs the app for the Supabase stub suite.
 *
 * Command line: `node tests/e2e-supabase/launcher-cli.mjs build | start` (this module has no import.meta so the unit
 * tests can import it).
 *   build  - next build into .next-stub with the stub values inlined
 *   start  - next start on 127.0.0.1:3101 (foreground; Ctrl+C or SIGTERM stops it)
 *
 * The child environment is built explicitly: anything RESTO_*, SUPABASE_* or NEXT_PUBLIC_SUPABASE_* from the
 * caller's environment is dropped first, so a real project's values (or a service-role key) cannot leak in.
 * The only Supabase target is the loopback stub with the fake key. Real credentials never appear here.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { APP_PORT, APP_URL, STUB_ANON_KEY, STUB_DIST_DIR, STUB_URL } from './config.mjs';

// The repository root. Scripts and Playwright always run from it; fail loudly if not.
const ROOT = process.cwd();
if (!fs.existsSync(path.join(ROOT, 'node_modules/next/dist/bin/next')) || !fs.existsSync(path.join(ROOT, 'next.config.mjs'))) {
  throw new Error('Run the stub suite from the repository root.');
}
const NEXT_BIN = path.join(ROOT, 'node_modules/next/dist/bin/next');
const DROPPED = /^(RESTO_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|NEXT_DIST_)/;

/** Refuses anything but the local stub. Called before every build or start. */
export function assertLoopbackStub(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1') {
    throw new Error('The stub suite may only target the loopback stub (http://127.0.0.1).');
  }
}

/** Child environment for next build / next start. Pure: pass the base environment in. */
export function buildStubEnv(base = process.env) {
  assertLoopbackStub(STUB_URL);
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && !DROPPED.test(key)) env[key] = value;
  }
  return {
    ...env,
    NODE_ENV: 'production',
    RESTO_DATA_SOURCE: 'supabase',
    RESTO_ENVIRONMENT: 'development',
    RESTO_DIST_DIR: STUB_DIST_DIR,
    NEXT_PUBLIC_SUPABASE_URL: STUB_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: STUB_ANON_KEY,
    // Loopback must not go through a proxy (this matters in sandboxes with HTTP_PROXY set).
    NO_PROXY: '127.0.0.1,localhost',
    no_proxy: '127.0.0.1,localhost',
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

/** Sign-in for the app under test: off, by e-mail (true), or with Google as well ('google'). */
const authEnv = (auth, port) => ({
  ...(auth ? { RESTO_AUTH_ENABLED: 'true' } : {}),
  ...(auth === 'google' ? { RESTO_AUTH_GOOGLE_ENABLED: 'true', RESTO_SITE_URL: `http://127.0.0.1:${port}` } : {}),
});

/** Throws a clear message when something already listens on the port. */
export function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', (error) => reject(new Error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Stop the other process first.` : error.message)));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(undefined)));
  });
}

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [NEXT_BIN, ...args], { cwd: ROOT, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 ? resolve(undefined) : reject(new Error(`next ${args[0]} exited with code ${code}`))));
  });
}

export function buildApp() {
  return run(['build'], buildStubEnv());
}

async function waitUntilReady(url, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`next start exited early (code ${child.exitCode}).`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      await res.arrayBuffer();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`The app did not become ready at ${url} within ${timeoutMs / 1000}s.`);
}

/**
 * Starts `next start` on the stub build. Clears Next's data cache first, so every start is a cold cache.
 * @returns {Promise<{ url: string, pid: number | undefined, stop: () => Promise<void>, logs: () => string }>}
 */
export async function startApp({ port = APP_PORT, readyTimeoutMs = 60_000, auth = false } = {}) {
  if (!fs.existsSync(path.join(ROOT, STUB_DIST_DIR, 'BUILD_ID'))) {
    throw new Error(`No stub build found in ${STUB_DIST_DIR}. Run: npm run build:stub`);
  }
  await assertPortFree(port);
  fs.rmSync(path.join(ROOT, STUB_DIST_DIR, 'cache', 'fetch-cache'), { recursive: true, force: true });
  const child = spawn(process.execPath, [NEXT_BIN, 'start', '-p', String(port), '-H', '127.0.0.1'], { cwd: ROOT, env: { ...buildStubEnv(), ...authEnv(auth, port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.stderr.on('data', (d) => (output += d));
  const url = `http://127.0.0.1:${port}`;
  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve(undefined);
      const kill = setTimeout(() => child.kill('SIGKILL'), 5000);
      child.once('exit', () => {
        clearTimeout(kill);
        resolve(undefined);
      });
      child.kill('SIGTERM');
    });
  try {
    // A static file, so the check never reaches the backend: a page request would warm the data cache.
    await waitUntilReady(`${url}/icon.svg`, child, readyTimeoutMs);
  } catch (error) {
    await stop();
    throw new Error(`${error.message}\n${output.slice(-2000)}`);
  }
  return { url, pid: child.pid, stop, logs: () => output };
}
