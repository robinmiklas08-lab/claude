import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig, type SupabasePublicConfig } from '@/lib/config';

/**
 * Stateless Supabase client for public catalogue reads.
 *
 * - Anon key only. It never reads cookies, so it is safe in prerendered and cached routes.
 * - No session is stored or refreshed.
 * - Every request is cached by Next.js for 60 seconds (next.revalidate), which also gives
 *   dynamic routes (/search, /restaurant/[slug], ...) the ISR-style freshness window.
 * - Failures are fast and predictable: each attempt times out after 6 s, and a failed GET is
 *   retried ONCE after 250 ms (network error or 502/503/504/520). The library's own retry
 *   (1 s, 2 s, 4 s backoff) is switched off. There is no demo fallback: a second failure throws.
 *
 * Use it from server code only. This file does not import `server-only` (it must load in the unit-test
 * runner); tests/unit/guards.spec.ts keeps it out of client bundles instead.
 */
export const PUBLIC_REVALIDATE_SECONDS = 60;
export const REQUEST_TIMEOUT_MS = 6000;
export const RETRY_DELAY_MS = 250;
const RETRYABLE_STATUS = new Set([502, 503, 504, 520]);
const RETRYABLE_METHODS = new Set(['GET', 'HEAD']);

type NextFetchInit = RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };

export interface PublicFetchOptions {
  retryDelayMs?: number;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * Wraps fetch with the Next revalidate hint, a per-attempt timeout and a single quick retry for
 * idempotent requests. Timeouts and caller aborts are never retried. Other init fields are untouched.
 */
export function createPublicFetch(base: typeof fetch = (...args) => fetch(...args), options: PublicFetchOptions = {}): typeof fetch {
  const retryDelayMs = options.retryDelayMs ?? RETRY_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  return async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const retryable = RETRYABLE_METHODS.has(method);
    for (let attempt = 0; ; attempt++) {
      const withNext: NextFetchInit = { ...init, signal: withTimeout(init?.signal, timeoutMs), next: { revalidate: PUBLIC_REVALIDATE_SECONDS } };
      let response: Response;
      try {
        response = await base(input, withNext);
      } catch (error) {
        const aborted = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
        if (aborted || !retryable || attempt >= 1) throw error;
        await sleep(retryDelayMs);
        continue;
      }
      if (retryable && attempt < 1 && RETRYABLE_STATUS.has(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        await sleep(retryDelayMs);
        continue;
      }
      return response;
    }
  };
}

export type PublicSupabaseClient = SupabaseClient;

export function createSupabasePublicClient(config: SupabasePublicConfig = getSupabasePublicConfig(), fetchImpl?: typeof fetch, options?: PublicFetchOptions): PublicSupabaseClient {
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // The library's own retry (up to 7 s of backoff) is replaced by the single quick retry in createPublicFetch.
    db: { retry: false },
    global: { fetch: createPublicFetch(fetchImpl, options) },
  });
}
