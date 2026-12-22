import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig, type SupabasePublicConfig } from '@/lib/config';

/**
 * Stateless Supabase client for public catalogue reads.
 *
 * - Anon key only. It never reads cookies, so it is safe in prerendered and cached routes.
 * - No session is stored or refreshed.
 * - Every request is cached by Next.js for 60 seconds (next.revalidate), which also gives
 *   dynamic routes (/search, /restaurant/[slug], ...) the ISR-style freshness window.
 *
 * Use it from server code only. This file does not import `server-only` (it must load in the unit-test
 * runner); tests/unit/guards.spec.ts keeps it out of client bundles instead.
 */
export const PUBLIC_REVALIDATE_SECONDS = 60;

type NextFetchInit = RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };

/** Wraps fetch so every request carries Next's revalidate hint. Other init fields are untouched. */
export function createPublicFetch(base: typeof fetch = (...args) => fetch(...args)): typeof fetch {
  return (input, init) => {
    const withNext: NextFetchInit = { ...init, next: { revalidate: PUBLIC_REVALIDATE_SECONDS } };
    return base(input, withNext);
  };
}

export type PublicSupabaseClient = SupabaseClient;

export function createSupabasePublicClient(config: SupabasePublicConfig = getSupabasePublicConfig(), fetchImpl?: typeof fetch): PublicSupabaseClient {
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: createPublicFetch(fetchImpl) },
  });
}
