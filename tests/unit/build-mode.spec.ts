import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { register } from '@/instrumentation';
import { buildModeProblem, resolveDataSource } from '@/lib/config';

// Build mode lock: a build made for one data source must never run as the other. The two mode-lock.spec.ts files
// (tests/e2e and tests/e2e-supabase) prove the same on real builds.
const ROOT = path.resolve(__dirname, '../..');
const MARKER = 'RESTO_BUILD_DATA_SOURCE';
const SUPABASE = { RESTO_DATA_SOURCE: 'supabase', RESTO_ENVIRONMENT: 'development' };
const DEMO = { RESTO_DATA_SOURCE: 'demo' };
type Env = Record<string, string | undefined>;

/** Runs `fn` with exactly these RESTO_* / NEXT_RUNTIME variables set, then restores the environment. */
async function withEnv<T>(env: Env, fn: () => T | Promise<T>): Promise<T> {
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) if (/^RESTO_|^NEXT_RUNTIME$/.test(key)) delete process.env[key];
  for (const [key, value] of Object.entries(env)) if (value !== undefined) process.env[key] = value;
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

let counter = 0;
/** The marker next.config.mjs would compile into a build made with this environment. */
const markerFor = (env: Env) =>
  withEnv(env, async () => {
    const url = `${pathToFileURL(path.join(ROOT, 'next.config.mjs')).href}?mode=${counter++}`;
    return ((await import(url)) as { default: { env?: Record<string, string> } }).default.env;
  });

test.describe.configure({ mode: 'serial' });

test.describe('build marker', () => {
  test('next.config.mjs and resolveDataSource agree for every combination of settings', async () => {
    const seen = new Set<string>();
    for (const RESTO_DATA_SOURCE of [undefined, '', 'demo', 'supabase', ' Supabase ', 'SUPABASE', 'supabase2', 'postgres']) {
      for (const RESTO_ENVIRONMENT of [undefined, '', 'development', ' Development ', 'production', 'dev']) {
        for (const RESTO_SUPABASE_PRODUCTION_ENABLED of [undefined, '', 'true', 'TRUE', ' true', '1', 'false']) {
          const env = { RESTO_DATA_SOURCE, RESTO_ENVIRONMENT, RESTO_SUPABASE_PRODUCTION_ENABLED };
          const { source } = resolveDataSource(env);
          expect(await markerFor(env), JSON.stringify(env)).toEqual({ [MARKER]: source });
          seen.add(source);
        }
      }
    }
    expect([...seen].sort()).toEqual(['demo', 'supabase']);
  });

  test('a marker variable in the build environment is ignored', async () => {
    expect(await markerFor({ ...DEMO, [MARKER]: 'supabase' })).toEqual({ [MARKER]: 'demo' });
    expect(await markerFor({ ...SUPABASE, [MARKER]: 'demo' })).toEqual({ [MARKER]: 'supabase' });
  });
});

test.describe('buildModeProblem', () => {
  test('matching modes are fine, including supabase that the rules turn back into demo', () => {
    expect(buildModeProblem('demo', {})).toBeNull();
    expect(buildModeProblem('demo', DEMO)).toBeNull();
    expect(buildModeProblem('supabase', SUPABASE)).toBeNull();
    expect(buildModeProblem('supabase', { RESTO_DATA_SOURCE: 'supabase', RESTO_SUPABASE_PRODUCTION_ENABLED: 'true' })).toBeNull();
    expect(buildModeProblem('demo', { RESTO_DATA_SOURCE: 'supabase' })).toBeNull(); // not allowed outside development
  });

  test('both mismatches are refused, and so is a Supabase build whose permission is missing at runtime', () => {
    expect(buildModeProblem('demo', SUPABASE)).toMatch(/made for "demo" data, but the runtime settings select "supabase"/);
    for (const env of [DEMO, {}, { RESTO_DATA_SOURCE: 'supabase' }]) {
      expect(buildModeProblem('supabase', env)).toMatch(/made for "supabase" data, but the runtime settings select "demo"/);
    }
  });

  test('a missing or altered marker is refused in both modes', () => {
    for (const marker of [undefined, '', ' ', 'Demo', 'demo ', 'SUPABASE', 'true', 'undefined']) {
      for (const env of [DEMO, SUPABASE]) expect(buildModeProblem(marker, env), String(marker)).toMatch(/missing a valid data source marker/);
    }
  });

  test('the message never repeats environment values', () => {
    const env = { ...SUPABASE, RESTO_DATA_SOURCE: ' SUPABASE ', NEXT_PUBLIC_SUPABASE_URL: 'https://secret-host.example', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'secret-key' };
    expect(buildModeProblem('secret-marker', env)).not.toMatch(/secret|SUPABASE /);
  });
});

test.describe('register (instrumentation.ts)', () => {
  /** Calls register() with process.exit and console.error replaced; exit throws so nothing runs after it. */
  async function run(env: Env) {
    const { exit } = process;
    const { error } = console;
    const calls = { exit: [] as unknown[], log: [] as string[], thrown: '' };
    process.exit = ((code?: number) => { calls.exit.push(code); throw new Error('exit called'); }) as typeof process.exit;
    console.error = (message: string) => { calls.log.push(message); };
    try {
      await withEnv(env, () => register());
    } catch (e) {
      calls.thrown = (e as Error).message;
    } finally {
      process.exit = exit;
      console.error = error;
    }
    return calls;
  }

  test('Node.js server: ends the process with code 1 and says why', async () => {
    for (const env of [{ [MARKER]: 'demo', ...SUPABASE }, { [MARKER]: 'supabase', ...DEMO }, { ...DEMO }]) {
      const calls = await run({ ...env, NEXT_RUNTIME: 'nodejs' });
      expect(calls.exit).toEqual([1]);
      expect(calls.log.join()).toContain('Refusing to run');
    }
  });

  test('middleware runtime: throws, and never calls process.exit', async () => {
    for (const env of [{ [MARKER]: 'demo', ...SUPABASE }, { [MARKER]: 'supabase', ...DEMO }, { ...DEMO }]) {
      const calls = await run({ ...env, NEXT_RUNTIME: 'edge' });
      expect(calls.exit).toEqual([]);
      expect(calls.thrown).toContain('Refusing to run');
    }
  });

  test('matching modes: does nothing', async () => {
    for (const NEXT_RUNTIME of ['nodejs', 'edge']) {
      for (const env of [{ [MARKER]: 'demo', ...DEMO }, { [MARKER]: 'supabase', ...SUPABASE }]) {
        expect(await run({ ...env, NEXT_RUNTIME })).toEqual({ exit: [], log: [], thrown: '' });
      }
    }
  });
});

test('middleware.ts exists: without it Next.js does not run the check in front of cached pages', () => {
  expect(fs.existsSync(path.join(ROOT, 'middleware.ts'))).toBe(true);
});
