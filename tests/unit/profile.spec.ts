import { expect, test } from '@playwright/test';
import { loadProfile, saveOwnProfile } from '../../lib/auth/profile';
import type { AuthOptions, CookieJar } from '../../lib/auth/session';
import { KEEP_CITY, readProfileForm, type ProfileValues } from '../../lib/profile';
import { STUB_ANON_KEY, STUB_AUTH } from '../e2e-supabase/config.mjs';
import { startStubServer, type StubServer } from '../e2e-supabase/stub-server.mjs';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ name: 'Anna', handle: 'anna', city: '', bio: '', ...fields })) data.set(name, value);
  return data;
};
const read = (fields: Record<string, string>, create = true) => readProfileForm(form(fields), create);

test.describe('the form', () => {
  test('trims, and counts characters like the database', () => {
    expect(read({ name: '  Anna Õun ', handle: ' @Anna.K_1 ', city: 'tallinn', bio: ' Hi ' })).toEqual({ values: { name: 'Anna Õun', handle: 'anna.k_1', citySlug: 'tallinn', bio: 'Hi' }, errors: {} });
    expect(read({ name: '😀'.repeat(50), bio: '😀'.repeat(300) }).errors).toEqual({});
    expect(read({ name: '😀'.repeat(51) }).errors.name).toContain('50');
    expect(read({ bio: 'a'.repeat(301) }).errors.bio).toContain('You have 301');
  });

  test('a line break counts once, although a form sends two characters', () => {
    const { values, errors } = read({ bio: `${'a'.repeat(298)}\r\nb` });
    expect(errors).toEqual({});
    expect(values.bio).toBe(`${'a'.repeat(298)}\nb`);
  });

  test('empty fields: the name is needed, city and bio are not', () => {
    expect(read({}).values).toMatchObject({ citySlug: null, bio: null });
    for (const name of ['', '   ', '\u200B', '\u3164', '\uFE0F']) expect(read({ name }).errors.name, JSON.stringify(name)).toBe('Enter your name.');
    expect(Object.keys(readProfileForm(new FormData(), true).errors)).toEqual(['name', 'handle']);
  });

  test('refuses hidden, text-direction and unstorable characters', () => {
    for (const bad of ['a\u202Eb', 'a\u0000b', 'a\tb', 'a\u2066b']) {
      expect(read({ name: bad }).errors.name, JSON.stringify(bad)).toContain('can’t be used');
      expect(read({ bio: bad }).errors.bio, JSON.stringify(bad)).toContain('can’t be used');
    }
    expect(read({ name: 'a\nb' }).errors.name).toContain('can’t be used');
  });

  test('usernames: capitals are the same letters, look-alikes are not', () => {
    expect(read({ handle: 'ANNA' }).values.handle).toBe('anna');
    for (const good of ['abc', 'a.b_c', '007', 'a'.repeat(30)]) expect(read({ handle: good }).errors.handle, good).toBeUndefined();
    for (const bad of ['', 'ab', 'a'.repeat(31), '.abc', 'abc_', 'a..b', 'a._b', 'a-b-c', 'a b c', 'õun', '\u212Aarl', 'İvan', 'ad\u0430m', 'abc\nd']) expect(read({ handle: bad }).errors.handle, bad).toBeTruthy();
  });

  test('changing a profile never carries a username, and an unlisted city can stay', () => {
    expect(read({ handle: 'new' }, false).values.handle).toBeNull();
    expect(read({ city: KEEP_CITY }).values.citySlug).toBeUndefined();
    for (const city of ['../x', 'a&b=c', 'A']) expect(read({ city }).errors.city).toBeTruthy();
  });
});

// The rest talks to the local stand-in over HTTP: the real library, no real project.
test.describe('reading and saving', () => {
  const [ANNA, BEN] = STUB_AUTH.accounts;
  const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
  const env = { RESTO_ENVIRONMENT: 'development' };
  let stub: StubServer;
  test.beforeEach(async () => {
    stub = await startStubServer({ port: 0 });
    process.env.NEXT_PUBLIC_SUPABASE_URL = stub.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = STUB_ANON_KEY;
    await call('/__auth?enabled=1');
  });
  test.afterEach(async () => {
    const { flags } = (await call('/__log')) as { flags: unknown[] };
    await stub.close();
    for (const [name, value] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['NEXT_PUBLIC_SUPABASE_ANON_KEY', saved.key]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    expect(flags).toEqual([]);
  });

  const call = async (path: string) => (await fetch(`${stub.url}${path}`)).json() as Promise<unknown>;
  const stored = async (email = ANNA) => (await call(`/__profile?email=${email}`)) as { profile: Record<string, unknown> | null; writes: number };
  type Jar = CookieJar & { written: number };
  const jarOf = async (email = ANNA, ttl = 3600): Promise<Jar> => {
    const cookies = new Map([['sb-127-auth-token', `base64-${Buffer.from(JSON.stringify(await call(`/__auth?session=${ttl}&as=${email}`))).toString('base64url')}`]]);
    const jar: Jar = {
      written: 0,
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      setAll(all) {
        jar.written += all.length;
        for (const c of all) if (c.options.maxAge === 0) cookies.delete(c.name); else cookies.set(c.name, c.value);
      },
    };
    return jar;
  };
  const values = (more: Partial<ProfileValues> = {}): ProfileValues => ({ name: 'Anna', handle: 'anna', citySlug: null, bio: null, ...more });
  const page: AuthOptions = { env };

  test('no profile, then created, read, changed', async () => {
    const jar = await jarOf();
    expect(await loadProfile(jar, page)).toEqual({ status: 'none' });
    const profile = { handle: 'anna', name: 'Anna', bio: 'Hi', hue: 30, city: { slug: 'tallinn-demo', name: expect.any(String) }, cityUnlisted: false };
    expect(await saveOwnProfile(jar, values({ citySlug: 'tallinn-demo', bio: 'Hi' }), { env })).toEqual({ status: 'saved', profile });
    expect(await loadProfile(jar, page)).toEqual({ status: 'ready', profile });
    expect(await saveOwnProfile(jar, values({ handle: null, name: 'Anna K' }), { env })).toEqual({ status: 'saved', profile: { ...profile, name: 'Anna K', bio: null, city: null } });
    expect((await stored()).writes).toBe(2);
  });

  test('one account never sees or changes the profile of another', async () => {
    await call(`/__profile?email=${ANNA}&handle=anna&bio=private`);
    const ben = await jarOf(BEN);
    expect(await loadProfile(ben, page)).toEqual({ status: 'none' });
    expect(await saveOwnProfile(ben, values({ handle: null, bio: 'x' }), { env })).toEqual({ status: 'missing' });
    expect((await stored()).profile).toMatchObject({ bio: 'private' });
  });

  test('refusals of the database are told apart', async () => {
    await call(`/__profile?email=${BEN}&handle=ben`);
    const jar = await jarOf();
    const save = async (more: Partial<ProfileValues>) => (await saveOwnProfile(jar, values(more), { env })).status;
    expect(await save({ handle: 'ben' })).toBe('taken');
    expect(await save({ handle: 'ad.min' })).toBe('reserved');
    expect(await save({ citySlug: 'atlantis' })).toBe('city');
    expect(await save({ handle: 'x' })).toBe('unavailable'); // a rule that the form should have caught
    expect((await stored()).writes).toBe(0);
    await call(`/__profile?email=${ANNA}&account=gone`);
    expect(await save({})).toBe('signed-out');
  });

  test('created twice at once: one profile, and both get it', async () => {
    const jar = await jarOf();
    const both = await Promise.all([saveOwnProfile(jar, values(), { env }), saveOwnProfile(jar, values({ handle: 'anna2' }), { env })]);
    expect(both.map((r) => r.status).sort()).toEqual(['exists', 'saved']);
    expect(both.map((r) => 'profile' in r && r.profile.handle)[0]).toBe((await stored()).profile?.handle);
    expect((await stored()).writes).toBe(1);
  });

  test('an answer that came too late: the next try finds the profile', async () => {
    const jar = await jarOf();
    await call('/__control?table=profiles&mode=late&ms=600&method=POST');
    expect(await saveOwnProfile(jar, values(), { env, timeoutMs: 200 })).toEqual({ status: 'unavailable' });
    await call('/__control?table=profiles&mode=ok');
    expect((await saveOwnProfile(jar, values(), { env })).status).toBe('exists');
  });

  test('an unlisted city stays until another one is chosen', async () => {
    await call(`/__profile?email=${ANNA}&handle=anna&city=closed-city`);
    const jar = await jarOf();
    expect(await loadProfile(jar, page)).toMatchObject({ profile: { city: null, cityUnlisted: true } });
    expect(await saveOwnProfile(jar, values({ handle: null, citySlug: undefined }), { env })).toMatchObject({ status: 'saved', profile: { cityUnlisted: true } });
    expect(await saveOwnProfile(jar, values({ handle: null, citySlug: null }), { env })).toMatchObject({ status: 'saved', profile: { city: null, cityUnlisted: false } });
  });

  test('an expired session is never "no profile": the library then sends the public key, and that is refused', async () => {
    const jar = await jarOf(ANNA, -30);
    const before = jar.getAll();
    expect(await loadProfile(jar, page)).toEqual({ status: 'unavailable' });
    expect(jar.getAll()).toEqual(before);
    expect(jar.written).toBe(0);
    expect(await saveOwnProfile(jar, values(), { env })).toMatchObject({ status: 'saved' }); // an action may refresh
  });

  test('every other failure is "unavailable", quickly and without touching the session', async () => {
    const jar = await jarOf();
    const before = jar.getAll();
    const answer = (body: unknown, status = 200): AuthOptions => ({ ...page, fetch: async () => Response.json(body, { status }) });
    const row = { id: '1', handle: 'anna', display_name: 'Anna', bio: null, city_id: null, hue: 30, city: null };
    expect(await loadProfile(jar, answer([row]))).toMatchObject({ status: 'ready' });
    for (const [name, options] of Object.entries({
      'the table is missing': answer({ code: 'PGRST205', message: 'x' }, 404),
      'not allowed': answer({ code: '42501', message: 'x' }, 403),
      'token refused': answer({ code: 'PGRST301', message: 'x' }, 401),
      'server error': answer({}, 503),
      'two rows': answer([row, row]),
      'a row without a name': answer([{ ...row, display_name: null }]),
      'not JSON': { ...page, fetch: async () => new Response('<html>') },
      'no connection': { ...page, fetch: () => Promise.reject(new TypeError('x')) },
      'no answer': { ...page, timeoutMs: 200, fetch: () => new Promise<Response>(() => {}) },
    } satisfies Record<string, AuthOptions>)) {
      const started = Date.now();
      expect(await loadProfile(jar, options), name).toEqual({ status: 'unavailable' });
      expect(Date.now() - started, name).toBeLessThan(900);
    }
    expect(jar.getAll()).toEqual(before);
    expect(jar.written).toBe(0);
  });

  test('only error codes are logged', async () => {
    const lines: string[] = [];
    const original = console.error;
    console.error = (...all: unknown[]) => { lines.push(all.join(' ')); };
    try {
      await call('/__control?table=profiles&mode=status&status=400');
      await saveOwnProfile(await jarOf(), values({ name: 'Secret Name', bio: 'secret bio', handle: 'secret' }), { env });
    } finally {
      console.error = original;
    }
    expect(lines).toEqual(['[resto] The profile could not be saved (STUB).']);
  });
});
