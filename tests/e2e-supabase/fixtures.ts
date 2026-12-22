import { expect, test as base, type BrowserContext } from '@playwright/test';
import { startApp, type AppProcess } from './launcher.mjs';
import { STUB_ANON_KEY, STUB_AUTH, STUB_URL } from './config.mjs';

export interface StubLog {
  hits: Record<string, number>;
  requests: { method: string; table: string; query: string }[];
  flags: { reason: string; table: string; detail?: string }[];
}

export type StubMode = 'ok' | 'empty' | 'status' | 'flaky' | 'slow' | 'drop';

/** Control client for the stub server (loopback). */
export class StubClient {
  /** True once a test changed the stub's behaviour or data (modes, ratings). See the `stub` fixture. */
  dirty = false;

  constructor(private readonly base: string = STUB_URL) {}

  private async call(path: string): Promise<unknown> {
    const res = await fetch(`${this.base}${path}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`stub ${path} -> ${res.status}`);
    return res.json();
  }
  reset() { return this.call('/__reset'); }
  /** `table` is a table name or '*'. `status` is used by mode 'status', `ms` by mode 'slow'. */
  mode(table: string, mode: StubMode, options: { status?: number; ms?: number } = {}) {
    this.dirty = true;
    const q = new URLSearchParams({ table, mode });
    if (options.status) q.set('status', String(options.status));
    if (options.ms) q.set('ms', String(options.ms));
    return this.call(`/__control?${q}`);
  }
  /** Gives one restaurant and one dish real-looking ratings (on) or removes them (off). */
  rated(on: boolean) { this.dirty = true; return this.call(`/__control?rated=${on ? 1 : 0}`); }
  async log(): Promise<StubLog> { return (await this.call('/__log')) as StubLog; }
  async hits(table: string): Promise<number> { return (await this.log()).hits[table] ?? 0; }
  /** Fails if the app ever sent a request the stub flags (seed column, select *, write, wrong key, unknown table). */
  async expectNoFlags() { expect((await this.log()).flags).toEqual([]); }
}

export interface AppServer {
  url: string;
  /** Stops and starts the app on a clean data cache (a "cold cache"). Reset the stub first if you count hits. */
  restart(): Promise<void>;
  logs(): string;
}

/**
 * - `stub`: control client; the stub is reset before every test. A test that changed modes or ratings leaves the
 *   app's 60 s data cache holding that data, so afterwards the stub is reset AND the app restarted (cold cache).
 *   That keeps tests independent of each other and of file order.
 * - `appServer`: the app, built for the stub (`npm run build:stub`), started once per worker on a cold cache.
 * Tests that count backend hits or need a cold cache call `appServer.restart()` first. The anon key never
 * appears in server logs: `expectCleanLogs` in a test can assert that.
 */
export const test = base.extend<{ stub: StubClient }, { appServer: AppServer }>({
  appServer: [
    async ({}, use) => {
      let app: AppProcess = await startApp();
      await use({
        get url() { return app.url; },
        async restart() { await app.stop(); app = await startApp(); },
        logs: () => app.logs(),
      });
      await app.stop();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  baseURL: async ({ appServer }, use) => { await use(appServer.url); },
  stub: async ({ appServer }, use) => {
    const client = new StubClient();
    await client.reset();
    await use(client);
    if (client.dirty) {
      await client.reset();
      await appServer.restart();
    }
  },
});

/** Control client for the Auth stand-in. */
export class AuthStub {
  private async call(path: string): Promise<unknown> {
    const res = await fetch(`${STUB_URL}${path}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`stub ${path} -> ${res.status}`);
    return res.json();
  }
  set(options: Record<string, string | number>) {
    return this.call(`/__auth?${new URLSearchParams(Object.entries(options).map(([k, v]): [string, string] => [k, String(v)]))}`);
  }
  /** Signs the browser in without the form, with an access token that lives `ttl` seconds (negative: already expired). */
  async giveSession(context: BrowserContext, ttl: number, email = STUB_AUTH.accounts[0]) {
    const value = `base64-${Buffer.from(JSON.stringify(await this.set({ session: ttl, as: email }))).toString('base64url')}`;
    await context.addCookies([{ name: 'sb-127-auth-token', value, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  }
  /** Reads an account's profile; with a handle, creates or replaces it first. `writes` counts what the app has stored. */
  async profile(email: string, fields: Record<string, string | number> = {}) {
    const query = new URLSearchParams({ email, ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v)])) });
    return (await this.call(`/__profile?${query}`)) as { profile: Record<string, string | number | null> | null; writes: number };
  }
  /** Makes requests to the profiles table fail or wait: only those with this method, if one is given. */
  async profileRule(rule: { mode: string; status?: number; ms?: number; method?: string }) {
    await this.call(`/__control?${new URLSearchParams({ table: 'profiles', ...Object.fromEntries(Object.entries(rule).map(([k, v]) => [k, String(v)])) })}`);
  }
  async log() { return (await this.call('/__authlog')) as { requests: string[]; flags: string[]; sessions: number }; }
}

/**
 * The same build with sign-in switched on, and the Auth stand-in. A separate app process: every other file of this suite runs
 * with sign-in off, where any request to Auth is flagged. After each test nothing may be flagged and no secret logged.
 */
const signInTest = (mode: true | 'google') => base.extend<{ auth: AuthStub }, { authApp: AppProcess }>({
  authApp: [
    async ({}, use) => {
      const app = await startApp({ auth: mode });
      await use(app);
      await app.stop();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  baseURL: async ({ authApp }, use) => { await use(authApp.url); },
  auth: [
    async ({ authApp }, use) => {
      const stub = new StubClient();
      await stub.reset();
      const auth = new AuthStub();
      await auth.set({ enabled: 1 });
      await use(auth);
      expect((await auth.log()).flags).toEqual([]);
      await stub.expectNoFlags(); // the catalogue is still read as a guest, never with the visitor's token
      expect(authApp.logs()).not.toMatch(new RegExp(`${STUB_ANON_KEY}|stub-refresh|eyJ|@example|${STUB_AUTH.code}|${STUB_AUTH.linkHash}|${STUB_AUTH.googleToken}|stub-auth-code`));
      await stub.reset();
    },
    { auto: true },
  ],
});
export const authTest = signInTest(true);
export const googleTest = signInTest('google');

/** The fake key must never be printed by the app. */
export function expectCleanLogs(logs: string) {
  expect(logs).not.toContain(STUB_ANON_KEY);
}

export { expect };
