/**
 * Safety guard for the opt-in LIVE suite, the only suite that talks to a real Supabase project.
 * It may target exactly one project (RESTO Development), with the public anon key, read-only.
 *
 *   node tests/e2e-live/live-guard.mjs check   dry run: evaluates every rule, no network, no build
 *   node tests/e2e-live/live-guard.mjs serve   used by playwright.supabase-live.config.ts: check, fingerprint, build, start
 *
 * Order, each step only after the previous one passed:
 *   1. checkLiveEnv: environment rules. No network, no build.
 *   2. verifyFingerprint: one GET; every visible restaurant must be demo data and `parnu-demo` must be there.
 *   3. next build / next start in .next-live, with the network locked: only GETs of the catalogue tables get out, and
 *      only through fetch. See lockServerNetwork for what is blocked and what cannot be.
 *
 * Project refs are never written here. The repository pins only SHA-256 fingerprints of the Development and
 * Production refs, so a wrong or swapped variable cannot turn Production into the allowed target.
 * Failure messages say which rule failed. They never contain a URL, a ref or a key.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import workerThreads from 'node:worker_threads';
import * as nextEnv from '@next/env';

export const LIVE_APP_PORT = 3102;
export const LIVE_APP_URL = `http://127.0.0.1:${LIVE_APP_PORT}`;
export const LIVE_DIST_DIR = '.next-live';
export const REQUIRED_CITY = 'parnu-demo';
/** Everything Discover and Search read. Other tables, RPC, auth and storage are refused. */
export const READABLE_TABLES = ['cities', 'restaurants', 'dishes'];

/** SHA-256 of the project refs (see above). */
export const PINNED_REFS = Object.freeze({
  development: 'c42c5578d3313cf4241cee1e36e98c736fdbc2c33560059e3c364d41137f7bfe',
  production: 'd34746c50b5ad407665cd090dcb081dd324b70576ff7c90a7cd9a681fb839b56',
});

const FINGERPRINT_LIMIT = 1000;
const REF = /^[a-z]{20}$/;
const FORBIDDEN_VAR = 'RESTO_E2E_FORBIDDEN_PROJECT_REFS';
const JWT = /[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;

export class LiveGuardError extends Error {
  constructor(reasons) {
    super(`Live suite refused:\n${reasons.map((r) => `  - ${r}`).join('\n')}`);
    this.name = 'LiveGuardError';
    this.reasons = reasons;
  }
}

export const hashRef = (ref) => createHash('sha256').update(ref).digest('hex');

/** The claims of a JWT, or null when the text is not one. The signature is not checked: this only detects mistakes. */
function jwtClaims(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

/**
 * Evaluates every environment rule and reports all failures at once. Pure: no network, no files, no process.env.
 * `pins` is replaced only by unit tests, which use invented refs.
 * @returns {{ ok: boolean, reasons: string[], target: { url: string, anonKey: string } | null }}
 */
export function checkLiveEnv(env, pins = PINNED_REFS) {
  const reasons = [];
  const refuse = (reason) => { if (!reasons.includes(reason)) reasons.push(reason); };
  const get = (name) => env[name] ?? '';

  if (get('RESTO_E2E_SUPABASE_LIVE') !== '1') refuse('RESTO_E2E_SUPABASE_LIVE must be exactly 1 (explicit opt-in).');
  if (get('RESTO_ENVIRONMENT') !== 'development') refuse('RESTO_ENVIRONMENT must be exactly development.');
  if (get('RESTO_DATA_SOURCE') !== 'supabase') refuse('RESTO_DATA_SOURCE must be exactly supabase.');
  if (get('RESTO_SUPABASE_PRODUCTION_ENABLED')) refuse('RESTO_SUPABASE_PRODUCTION_ENABLED must not be set.');

  // The one allowed project.
  const devRef = get('RESTO_E2E_DEV_PROJECT_REF');
  if (!devRef) refuse('RESTO_E2E_DEV_PROJECT_REF is missing.');
  else if (!REF.test(devRef)) refuse('RESTO_E2E_DEV_PROJECT_REF is not a project ref (20 lowercase letters).');
  else if (hashRef(devRef) !== pins.development) refuse('RESTO_E2E_DEV_PROJECT_REF is not the RESTO Development project.');

  // The denied projects: the list is required and must name Production.
  const forbidden = get(FORBIDDEN_VAR).split(',').map((r) => r.trim()).filter(Boolean);
  if (!forbidden.length) refuse(`${FORBIDDEN_VAR} is missing.`);
  else {
    if (!forbidden.every((r) => REF.test(r))) refuse(`${FORBIDDEN_VAR} contains something that is not a project ref.`);
    if (!forbidden.some((r) => hashRef(r) === pins.production)) refuse(`${FORBIDDEN_VAR} does not name the Production project.`);
    if (devRef && forbidden.includes(devRef)) refuse('The Development ref is also on the forbidden list.');
  }

  const url = get('NEXT_PUBLIC_SUPABASE_URL');
  if (!url) refuse('NEXT_PUBLIC_SUPABASE_URL is missing.');
  else if (!devRef || url !== `https://${devRef}.supabase.co`) refuse('NEXT_PUBLIC_SUPABASE_URL is not exactly the Development project URL.');

  const anonKey = get('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!anonKey) refuse('NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.');
  else if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(anonKey)) {
    const claims = /^[\w-]+\.[\w-]+\.[\w-]+$/.test(anonKey) ? jwtClaims(anonKey) : null;
    if (!claims) refuse('NEXT_PUBLIC_SUPABASE_ANON_KEY is not a recognised public key.');
    else {
      if (claims.role !== 'anon') refuse('NEXT_PUBLIC_SUPABASE_ANON_KEY is not an anon key.');
      if (!devRef || claims.ref !== devRef) refuse('NEXT_PUBLIC_SUPABASE_ANON_KEY belongs to another project.');
    }
  }

  // Whole environment: no privileged key and no trace of a forbidden project, under any variable name.
  for (const [name, value] of Object.entries(env)) {
    if (!value) continue;
    if (/SERVICE_?ROLE/i.test(name) || /^SUPABASE_(SECRET|ACCESS_TOKEN|DB_PASSWORD|JWT_SECRET)/i.test(name)) refuse(`${name} must not be set.`);
    if (/sb_secret_/.test(value)) refuse(`${name} holds a Supabase secret key.`);
    const claims = (value.match(JWT) ?? []).map(jwtClaims).filter(Boolean);
    if (claims.some((c) => c.role === 'service_role' || c.role === 'supabase_admin')) refuse(`${name} holds a service-role key.`);
    if (name === FORBIDDEN_VAR) continue;
    const refs = [...(value.toLowerCase().match(/(?<![a-z])[a-z]{20}(?![a-z])/g) ?? []), ...claims.map((c) => c.ref).filter((r) => typeof r === 'string')];
    if (refs.some((r) => hashRef(r) === pins.production || forbidden.includes(r)) || forbidden.some((r) => value.toLowerCase().includes(r))) {
      refuse(`${name} refers to a forbidden project.`);
    }
  }

  return { ok: reasons.length === 0, reasons, target: reasons.length ? null : { url, anonKey } };
}

/** Throws LiveGuardError unless every rule passes. */
export function assertLiveAllowed(env, pins = PINNED_REFS) {
  const { target, reasons } = checkLiveEnv(env, pins);
  if (!target) throw new LiveGuardError(reasons);
  return target;
}

/** The environment Next would really see: `base` plus the .env files in `dir`. process.env is left as it was. */
export function effectiveEnv(dir = process.cwd(), base = process.env) {
  const load = nextEnv.loadEnvConfig ?? nextEnv.default.loadEnvConfig;
  const saved = { ...process.env };
  const replace = (next) => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    for (const [key, value] of Object.entries(next)) if (value !== undefined) process.env[key] = value;
  };
  const source = { ...base };
  try {
    replace({ ...source, NODE_ENV: 'production' });
    load(dir, false, { info() {}, error() {} }, true);
    return { ...process.env };
  } finally {
    replace(saved);
  }
}

/** Refuses anything but a GET/HEAD of a catalogue table on `origin`. */
export function assertReadOnlyRequest(url, method, origin) {
  const verb = String(method ?? 'GET').toUpperCase();
  if (verb !== 'GET' && verb !== 'HEAD') throw new LiveGuardError([`A ${verb} request was blocked: the live suite is read-only.`]);
  const parsed = new URL(url);
  if (parsed.origin !== origin || parsed.username || parsed.password) throw new LiveGuardError(['A request to an unexpected host was blocked.']);
  const table = /^\/rest\/v1\/([a-z_]+)$/.exec(parsed.pathname)?.[1];
  if (!table || !READABLE_TABLES.includes(table)) throw new LiveGuardError(['A request outside the readable catalogue tables was blocked.']);
}

/** fetch that sends only allowed reads and never follows a redirect to somewhere else. */
export function createReadOnlyFetch(base, origin) {
  return async (input, init) => {
    const isRequest = typeof Request !== 'undefined' && input instanceof Request;
    assertReadOnlyRequest(isRequest ? input.url : String(input), init?.method ?? (isRequest ? input.method : 'GET'), origin);
    return base(input, { ...init, redirect: 'error' });
  };
}

/** True only while a request that passed assertReadOnlyRequest is being sent. */
const allowedRead = new AsyncLocalStorage();

export function installReadOnlyFetch(origin) {
  const send = globalThis.fetch.bind(globalThis);
  globalThis.fetch = createReadOnlyFetch((input, init) => allowedRead.run(true, () => send(input, init)), origin);
}

/**
 * Locks the network of this process: the read-only fetch above becomes the only way out.
 *   - Every TCP and TLS client in Node (http, https, http2, net, tls, WebSocket packages) opens its connection through
 *     Socket.prototype.connect. It now works only for an allowed read, and only to `origin`.
 *   - Node's own WebSocket and EventSource, UDP and worker threads are refused. A thread would start with an unlocked
 *     fetch; Next does not use threads by default (it uses child processes, which load this lock through NODE_OPTIONS).
 * This stops mistakes, not hostile code: other programs (curl), native addons, Node internals and a child process
 * started without NODE_OPTIONS are out of reach. Row level security stays the last line of defence.
 */
function lockServerNetwork(origin) {
  installReadOnlyFetch(origin);
  const { protocol, hostname, port } = new URL(origin);
  const allowedPort = Number(port || (protocol === 'https:' ? 443 : 80));
  const refuse = (what) => { throw new LiveGuardError([`${what} was blocked: only the read-only fetch may use the network.`]); };
  const refusedClass = (what) => class { constructor() { refuse(what); } };

  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function lockedConnect(...args) {
    // connect(options), connect(port, host), connect(path), or the array net.connect() builds from any of them.
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const to = first !== null && typeof first === 'object' ? first : { port: first, host: args[1] };
    if (!allowedRead.getStore() || to.path || to.host !== hostname || Number(to.port) !== allowedPort) refuse('A direct network connection');
    return connect.apply(this, args);
  };
  dgram.Socket.prototype.send = () => refuse('A UDP message');
  dgram.Socket.prototype.connect = () => refuse('A UDP connection');
  workerThreads.Worker = refusedClass('A worker thread');
  syncBuiltinESMExports(); // the same for `import { Worker } from 'node:worker_threads'`
  for (const name of ['WebSocket', 'EventSource']) Object.defineProperty(globalThis, name, { value: refusedClass(`A ${name}`), configurable: true, writable: true });
}

/** One anon GET. Refuses unless all visible restaurants and their cities are demo data and the demo city is present. */
export async function verifyFingerprint(target, baseFetch = fetch) {
  const refuse = (reason) => { throw new LiveGuardError([reason]); };
  const read = createReadOnlyFetch(baseFetch, new URL(target.url).origin);
  let rows;
  try {
    const response = await read(`${target.url}/rest/v1/restaurants?select=is_demo,city:cities(slug,is_demo)&limit=${FINGERPRINT_LIMIT}`, {
      headers: { apikey: target.anonKey, ...(target.anonKey.startsWith('sb_') ? {} : { authorization: `Bearer ${target.anonKey}` }) },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) refuse(`The fingerprint read failed (HTTP ${response.status}).`);
    rows = await response.json();
  } catch (error) {
    if (error instanceof LiveGuardError) throw error;
    refuse('The fingerprint read failed (network error or invalid answer).');
  }
  if (!Array.isArray(rows) || rows.length === 0) refuse('The project shows no restaurants, so it cannot be recognised.');
  if (rows.length >= FINGERPRINT_LIMIT) refuse('Too many restaurants to verify every one.');
  if (!rows.every((r) => r?.is_demo === true && r.city?.is_demo === true)) refuse('The project shows data that is not demo data.');
  if (!rows.some((r) => r.city.slug === REQUIRED_CITY)) refuse('The expected demo city is missing.');
  return { restaurants: rows.length };
}

const PRELOAD_FLAG = 'RESTO_E2E_LIVE_PRELOAD';
const KEPT = ['RESTO_E2E_SUPABASE_LIVE', 'RESTO_E2E_DEV_PROJECT_REF', FORBIDDEN_VAR];
const DROPPED = /^(RESTO_|SUPABASE_|NEXT_PUBLIC_|NEXT_DIST_|DATABASE_URL|DIRECT_URL|POSTGRES|PG|NODE_OPTIONS$)/;

/** Environment of next build / next start. Refuses first, then keeps only what the live run needs. */
export function buildLiveEnv(base, modulePath, pins = PINNED_REFS) {
  const target = assertLiveAllowed(base, pins);
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && (!DROPPED.test(key) || KEPT.includes(key))) env[key] = value;
  }
  return {
    ...env,
    NODE_ENV: 'production',
    NODE_OPTIONS: `--import=${pathToFileURL(modulePath).href}`,
    [PRELOAD_FLAG]: '1',
    RESTO_DATA_SOURCE: 'supabase',
    RESTO_ENVIRONMENT: 'development',
    RESTO_DIST_DIR: LIVE_DIST_DIR,
    NEXT_PUBLIC_SUPABASE_URL: target.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: target.anonKey,
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

async function serve(root, modulePath) {
  const base = effectiveEnv(root);
  const target = assertLiveAllowed(base);
  const env = buildLiveEnv(base, modulePath);
  await verifyFingerprint(target);

  const dist = path.join(root, LIVE_DIST_DIR);
  const clean = () => fs.rmSync(dist, { recursive: true, force: true });
  let child;
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => { stopping = true; child?.kill('SIGTERM'); });
  }
  const next = (...args) => new Promise((resolve, reject) => {
    child = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), ...args], { cwd: root, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 || stopping ? resolve() : reject(new Error(`next ${args[0]} exited with code ${code}`))));
  });
  clean();
  try {
    await next('build');
    if (!stopping) await next('start', '-p', String(LIVE_APP_PORT), '-H', '127.0.0.1');
  } finally {
    clean();
  }
}

async function main(command, modulePath) {
  const root = process.cwd();
  if (command === 'check') {
    assertLiveAllowed(effectiveEnv(root));
    console.log('Live guard: every environment rule passed (dry run: no network, no build).');
  } else if (command === 'serve') await serve(root, modulePath);
  else throw new Error('Usage: node tests/e2e-live/live-guard.mjs check | serve');
}

if (process.env[PRELOAD_FLAG] === '1') {
  // Loaded inside next build / next start: check once more, then lock the network before any app code runs.
  lockServerNetwork(new URL(assertLiveAllowed(process.env).url).origin);
} else if (/[\\/]live-guard\.mjs$/.test(process.argv[1] ?? '')) {
  main(process.argv[2], process.argv[1]).catch((error) => {
    console.error(error instanceof Error ? error.message : 'Live guard failed.');
    process.exitCode = 1;
  });
}
