import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { GOOGLE_CALLBACK_PATH, isFlowCookie, sessionCookieOptions, siteOrigin, SIGN_IN_TIMEOUT_MS, type GoogleProblem } from '@/lib/auth/config';
import { UNAVAILABLE, withAuth, type AuthOptions, type CookieJar } from '@/lib/auth/session';
import { getSupabasePublicConfig } from '@/lib/config';

/**
 * Sign-in with Google (Step 5B-2C), through Supabase Auth with PKCE. Server only, like session.ts.
 *
 * The browser that starts gets a one-time secret in an HttpOnly cookie. The code that comes back works only together with that
 * secret, so a link with somebody else's code signs nobody in. Nothing is taken from the request that could choose where to go.
 */

/** Returns the address of Supabase Auth to send the browser to, or null. No request is made here. */
export async function startGoogle(jar: CookieJar, options: AuthOptions = {}): Promise<string | null> {
  const origin = siteOrigin(options.env ?? process.env);
  if (!origin) return null;
  const result = await withAuth(jar, (auth) => auth.signInWithOAuth({
    provider: 'google', options: { redirectTo: `${origin}${GOOGLE_CALLBACK_PATH}` },
  }), options);
  if (result === UNAVAILABLE || result.error || !result.data.url) return null;
  return new URL(result.data.url).origin === new URL(getSupabasePublicConfig().url).origin ? result.data.url : null;
}

/**
 * Ends the flow with what the callback address holds. Returns what went wrong, or null when the visitor is signed in.
 * The secret belongs to one attempt, so it is removed whatever the outcome. An earlier session is only ever replaced by a new one.
 */
export async function finishGoogle(jar: CookieJar, query: URLSearchParams, options: AuthOptions = {}): Promise<GoogleProblem | null> {
  try {
    return await readCallback(jar, query, options);
  } finally {
    const left = jar.getAll().filter((c) => isFlowCookie(c.name));
    if (left.length > 0) {
      const gone = { ...sessionCookieOptions(options.env ?? process.env), maxAge: 0 };
      jar.setAll(left.map(({ name }) => ({ name, value: '', options: gone })), {});
    }
  }
}

async function readCallback(jar: CookieJar, query: URLSearchParams, options: AuthOptions): Promise<GoogleProblem | null> {
  if (query.has('error') || query.has('error_code')) {
    // Anyone can write this address, so its texts are never shown or logged.
    if (query.get('error_code') === 'signup_disabled') return 'no-account';
    return query.get('error') === 'access_denied' && !query.has('error_code') ? 'cancelled' : 'failed';
  }
  const codes = query.getAll('code');
  if (codes.length !== 1 || !/^[\w-]{16,128}$/.test(codes[0])) return 'failed';

  let result;
  try {
    result = await withAuth(jar, (auth) => auth.exchangeCodeForSession(codes[0]), { timeoutMs: SIGN_IN_TIMEOUT_MS, ...options });
  } catch {
    result = UNAVAILABLE;
  }
  if (result === UNAVAILABLE || isAuthRetryableFetchError(result.error) || result.error?.status === 429) return 'unavailable';
  return result.error || !result.data.session ? 'failed' : null;
}
