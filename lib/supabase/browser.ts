'use client';

import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicConfig } from '@/lib/config';

/**
 * Browser Supabase client. Uses the public anon key only; access is
 * limited by Row Level Security. Not used by any screen yet (Step 1).
 */
export function createSupabaseBrowserClient() {
  const { url, anonKey } = getSupabasePublicConfig();
  return createBrowserClient(url, anonKey);
}
