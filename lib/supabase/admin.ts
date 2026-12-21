import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '@/lib/config';

/**
 * Service-role Supabase client. BYPASSES Row Level Security.
 *
 * Server only, for maintenance jobs (seed, storage processing, export and
 * deletion jobs). Never use it to serve a user request, and never import it
 * from client code. The key is read from SUPABASE_SERVICE_ROLE_KEY, which
 * must never be prefixed NEXT_PUBLIC_.
 */
export function createSupabaseAdminClient() {
  const { url } = getSupabasePublicConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set (see .env.example).');
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
