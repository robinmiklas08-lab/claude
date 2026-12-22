import type { SupabaseClient } from '@supabase/supabase-js';
import { SIGN_IN_TIMEOUT_MS } from '@/lib/auth/config';
import { UNAVAILABLE, withAuth, type AuthOptions, type CookieJar } from '@/lib/auth/session';
import type { Profile, ProfileState, ProfileValues } from '@/lib/profile';

/**
 * The visitor's own profile (Step 5B-2D). Server only, like session.ts. Every request carries the visitor's token and the public
 * key, so the policies of migration 0004 decide whose row it is. The owner column cannot be read, so no filter names it.
 *
 * Without a usable token the library sends the public key alone. The database refuses that, and a refusal is never "no profile".
 * Only error codes are logged, never what somebody typed.
 */

export const PROFILE_COLUMNS = ['id', 'handle', 'display_name', 'bio', 'city_id', 'hue'] as const;
const PROFILE_SELECT = `${PROFILE_COLUMNS.join(',')},city:cities(slug,name)`;

export type SaveResult =
  | { status: 'saved' | 'exists'; profile: Profile }
  | { status: 'taken' | 'reserved' | 'city' | 'signed-out' | 'missing' | 'unavailable' };

interface Row { id: string; profile: Profile }
interface Failure { code?: string; message?: string }

function toRow(value: unknown): Row | null {
  const r = value as Record<string, unknown>;
  const city = r.city as { slug?: unknown; name?: unknown } | null | undefined;
  if (typeof r.id !== 'string' || typeof r.handle !== 'string' || typeof r.display_name !== 'string' || typeof r.hue !== 'number') return null;
  if (r.bio !== null && typeof r.bio !== 'string') return null;
  const known = city && typeof city.slug === 'string' && typeof city.name === 'string' ? { slug: city.slug, name: city.name } : null;
  return { id: r.id, profile: { handle: r.handle, name: r.display_name, bio: r.bio, hue: r.hue, city: known, cityUnlisted: !known && typeof r.city_id === 'string' } };
}

function unavailable(step: string, error?: Failure | null): { status: 'unavailable' } {
  console.error(`[resto] The profile could not be ${step} (${error?.code || 'no usable answer'}).`);
  return { status: 'unavailable' };
}

async function readOwn(client: SupabaseClient): Promise<{ status: 'ready'; row: Row } | { status: 'none' } | { status: 'unavailable' }> {
  // Two rows would mean that the policies are broken; maybeSingle() answers that with an error.
  const { data, error } = await client.from('profiles').select(PROFILE_SELECT).retry(false).maybeSingle();
  if (error) return unavailable('read', error);
  if (data === null) return { status: 'none' };
  const row = toRow(data);
  return row ? { status: 'ready', row } : unavailable('read');
}

/** Ask only for a visitor whose sign-in has been verified (readAuthState). It never refreshes, changes or removes the session. */
export async function loadProfile(jar: CookieJar, options: AuthOptions = {}): Promise<ProfileState> {
  try {
    const result = await withAuth({ getAll: () => jar.getAll(), setAll: () => {} }, (_auth, client) => readOwn(client), { ...options, mayRefresh: false });
    if (result === UNAVAILABLE) return unavailable('read');
    return result.status === 'ready' ? { status: 'ready', profile: result.row.profile } : result;
  } catch {
    return unavailable('read');
  }
}

/** Creates the profile when `values` hold a username, otherwise changes the existing one. Safe to repeat after a lost answer. */
export async function saveOwnProfile(jar: CookieJar, values: ProfileValues, options: AuthOptions = {}): Promise<SaveResult> {
  try {
    const result = await withAuth(jar, (_auth, client) => save(client, values), { timeoutMs: SIGN_IN_TIMEOUT_MS, ...options });
    return result === UNAVAILABLE ? unavailable('saved') : result;
  } catch {
    return unavailable('saved');
  }
}

async function save(client: SupabaseClient, { name, handle, citySlug, bio }: ProfileValues): Promise<SaveResult> {
  const fields: Record<string, string | null> = { display_name: name, bio };
  if (citySlug === null) fields.city_id = null;
  else if (citySlug !== undefined) {
    const { data, error } = await client.from('cities').select('id').eq('slug', citySlug).retry(false).maybeSingle();
    if (error) return unavailable('saved', error);
    if (!data) return { status: 'city' };
    fields.city_id = String(data.id);
  }

  let answer;
  if (handle === null) {
    const own = await readOwn(client);
    if (own.status !== 'ready') return own.status === 'none' ? { status: 'missing' } : own;
    answer = await client.from('profiles').update(fields).eq('id', own.row.id).select(PROFILE_SELECT).maybeSingle();
    if (!answer.error && answer.data === null) return { status: 'missing' };
  } else {
    // Not an upsert: that needs the right to change a username, which nobody has.
    answer = await client.from('profiles').insert({ ...fields, handle }).select(PROFILE_SELECT).single();
  }
  if (!answer.error) {
    const row = toRow(answer.data);
    return row ? { status: 'saved', profile: row.profile } : unavailable('saved');
  }

  switch (/"(profiles_\w+)"/.exec(answer.error.message)?.[1]) {
    case 'profiles_handle_key': return { status: 'taken' };
    case 'profiles_handle_not_reserved': return { status: 'reserved' };
    case 'profiles_city_id_fkey': return { status: 'city' };
    case 'profiles_auth_user_id_fkey': return { status: 'signed-out' }; // the account is gone, the token is not yet
    case 'profiles_auth_user_id_key': { // a double click, another tab, or an answer that was lost
      const own = await readOwn(client);
      return own.status === 'ready' ? { status: 'exists', profile: own.row.profile } : unavailable('saved', answer.error);
    }
    default: return unavailable('saved', answer.error);
  }
}
