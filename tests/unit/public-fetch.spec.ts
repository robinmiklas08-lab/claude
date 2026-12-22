import { expect, test } from '@playwright/test';
import { createSupabaseRepository, SupabaseQueryError } from '@/lib/data/supabase-repository';
import { createPublicFetch, createSupabasePublicClient, REQUEST_TIMEOUT_MS, RETRY_DELAY_MS } from '@/lib/supabase/public';
import { cityRow } from './fixtures';
import { startStub, STUB_ANON_KEY, type StubResponse } from './stub-postgrest';

const ok = () => new Response('[]', { status: 200 });
const status = (code: number) => new Response('{}', { status: code });

test.describe('public fetch: one quick retry, no long delays', () => {
  test('defaults are quick and bounded', () => {
    expect(RETRY_DELAY_MS).toBeLessThanOrEqual(500);
    expect(REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  test('a GET that fails once with a network error is retried once and succeeds', async () => {
    let calls = 0;
    const f = createPublicFetch(async () => { calls++; if (calls === 1) throw new TypeError('fetch failed'); return ok(); }, { retryDelayMs: 5 });
    expect((await f('http://127.0.0.1:1/x')).status).toBe(200);
    expect(calls).toBe(2);
  });

  test('retryable statuses (502, 503, 504, 520) are retried exactly once', async () => {
    for (const code of [502, 503, 504, 520]) {
      let calls = 0;
      const f = createPublicFetch(async () => { calls++; return calls === 1 ? status(code) : ok(); }, { retryDelayMs: 5 });
      expect((await f('http://127.0.0.1:1/x', { method: 'GET' })).status).toBe(200);
      expect(calls).toBe(2);
    }
  });

  test('a second failure is returned or thrown: never a third attempt', async () => {
    let calls = 0;
    const fStatus = createPublicFetch(async () => { calls++; return status(503); }, { retryDelayMs: 5 });
    expect((await fStatus('http://127.0.0.1:1/x')).status).toBe(503);
    expect(calls).toBe(2);
    calls = 0;
    const fThrow = createPublicFetch(async () => { calls++; throw new TypeError('fetch failed'); }, { retryDelayMs: 5 });
    await expect(fThrow('http://127.0.0.1:1/x')).rejects.toThrow('fetch failed');
    expect(calls).toBe(2);
  });

  test('other statuses (400, 401, 404, 500) are never retried', async () => {
    for (const code of [400, 401, 404, 500]) {
      let calls = 0;
      const f = createPublicFetch(async () => { calls++; return status(code); }, { retryDelayMs: 5 });
      expect((await f('http://127.0.0.1:1/x')).status).toBe(code);
      expect(calls).toBe(1);
    }
  });

  test('writes are never retried', async () => {
    let calls = 0;
    const f = createPublicFetch(async () => { calls++; return status(503); }, { retryDelayMs: 5 });
    expect((await f('http://127.0.0.1:1/x', { method: 'POST', body: '{}' })).status).toBe(503);
    expect(calls).toBe(1);
  });

  test('a timeout is not retried and ends within the timeout', async () => {
    let calls = 0;
    const hang = (_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      calls++;
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')));
    });
    const f = createPublicFetch(hang as typeof fetch, { retryDelayMs: 5, timeoutMs: 80 });
    const started = Date.now();
    await expect(f('http://127.0.0.1:1/x')).rejects.toBeTruthy();
    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(1500);
  });

  test('a caller abort is not retried', async () => {
    let calls = 0;
    const controller = new AbortController();
    const f = createPublicFetch(async (_i, init) => { calls++; controller.abort(); init?.signal?.throwIfAborted(); return ok(); }, { retryDelayMs: 5 });
    await expect(f('http://127.0.0.1:1/x', { signal: controller.signal })).rejects.toBeTruthy();
    expect(calls).toBe(1);
  });

  test('every attempt keeps the 60 s revalidate hint, headers and method', async () => {
    const seen: RequestInit[] = [];
    let calls = 0;
    const f = createPublicFetch(async (_i, init) => { seen.push(init ?? {}); calls++; return calls === 1 ? status(503) : ok(); }, { retryDelayMs: 5 });
    await f('http://127.0.0.1:1/x', { method: 'GET', headers: { apikey: 'k' } });
    expect(seen).toHaveLength(2);
    for (const init of seen) {
      expect((init as { next?: unknown }).next).toEqual({ revalidate: 60 });
      expect(init.headers).toEqual({ apikey: 'k' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });
});

test.describe('retry through the real client against a loopback stub', () => {
  const run = async (answers: StubResponse[], act: (repo: ReturnType<typeof createSupabaseRepository>) => Promise<unknown>) => {
    let i = 0;
    const stub = await startStub(() => answers[Math.min(i++, answers.length - 1)]);
    try {
      const client = createSupabasePublicClient({ url: stub.url, anonKey: STUB_ANON_KEY }, undefined, { retryDelayMs: 20 });
      const started = Date.now();
      let outcome: unknown;
      try { outcome = await act(createSupabaseRepository(() => client)); } catch (e) { outcome = e; }
      return { outcome, requests: stub.requests.length, ms: Date.now() - started };
    } finally {
      await stub.close();
    }
  };

  test('one 503 then success: 2 requests, quick', async () => {
    const r = await run([{ status: 503, body: { message: 'schema cache' } }, { body: [cityRow()] }], (repo) => repo.listCities());
    expect(r.requests).toBe(2);
    expect(Array.isArray(r.outcome) && r.outcome.length).toBe(1);
    expect(r.ms).toBeLessThan(2000);
  });

  test('persistent 503: exactly 2 requests, then a typed error, in well under the old 7 s', async () => {
    const r = await run([{ status: 503, body: { message: 'down' } }], (repo) => repo.listCities());
    expect(r.requests).toBe(2);
    expect(r.outcome).toBeInstanceOf(SupabaseQueryError);
    expect(r.ms).toBeLessThan(2500);
  });

  test('a 500 is not retried and there is no demo fallback', async () => {
    const r = await run([{ status: 500, body: { message: 'boom' } }], (repo) => repo.listRestaurants());
    expect(r.requests).toBe(1);
    expect(r.outcome).toBeInstanceOf(SupabaseQueryError);
  });
});
