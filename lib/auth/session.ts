import { createServerClient, stringFromBase64URL, type CookieOptions } from '@supabase/ssr';
import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import {
  FLOW_MAX_AGE, isFlowCookie, isMainFlowCookie, isSessionCookie, SESSION_TIMEOUT_MS, sessionCookieMaxAge, sessionCookieOptions, SIGNED_OUT_COOKIE,
  signedOutCookieOptions, signedOutSessions, withSignedOutSession,
} from '@/lib/auth/config';
import { getSupabasePublicConfig } from '@/lib/config';

/**
 * Sessions on the server (Step 5B-2B), shared by middleware.ts, pages and server actions. Never import this from client code
 * (tests/unit/guards.spec.ts checks it). It does not import `server-only`, because the unit-test runner must load it.
 *
 * An outage is not a sign-out: a timeout, a network error, a rate limit or an unknown answer leaves the cookies as they are.
 * They are removed only when Auth says that the session has ended, or when the user signs out.
 *
 * A sign-out is final. Another tab may be refreshing the same session at that moment, and its late answer puts the session cookie
 * back. The browser therefore remembers the ids of signed-out sessions, and such a cookie counts as no session at all.
 */

export interface SessionUser {
  id: string;
  email: string;
}

export type AuthState = { status: 'guest' } | { status: 'signed-in'; user: SessionUser } | { status: 'unavailable' };

export interface CookieToSet {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface CookieJar {
  getAll(): { name: string; value: string }[];
  /** `headers` stop caches from storing a response that sets a session. */
  setAll(cookies: CookieToSet[], headers: Record<string, string>): void;
}

export const UNAVAILABLE = Symbol('auth-unavailable');

/** Answers that mean "this session is over". Any other refusal of a session is treated as an outage. */
const SESSION_ENDED = new Set([
  'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned', 'bad_jwt',
]);

const REFRESH_REFUSED = 'resto_refresh_not_allowed';

async function isOutage(url: string, response: Response): Promise<boolean> {
  if (response.ok) return false;
  if (response.status >= 500) return true;
  if (!/\/auth\/v1\/(token\?grant_type=refresh_token|user)(&|\?|$)/.test(url)) return false; // sign-in requests: the caller reads the refusal
  const body = (await response.clone().json().catch(() => null)) as { error_code?: unknown; code?: unknown } | null;
  return !SESSION_ENDED.has(String(body?.error_code ?? body?.code));
}

/** After a sign-in with Google, Supabase also hands over Google's own tokens. The app never uses them, so they are not stored. */
async function withoutProviderTokens(response: Response): Promise<Response> {
  const session = (await response.json()) as Record<string, unknown>;
  delete session.provider_token;
  delete session.provider_refresh_token;
  return Response.json(session, { status: response.status });
}

export interface AuthOptions {
  timeoutMs?: number;
  /**
   * False for a page: it cannot store the new session, and every refresh makes the previous one worthless.
   * Only middleware.ts and server actions may refresh.
   */
  mayRefresh?: boolean;
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
}

/**
 * Runs `work` with an Auth client on these cookies; `client` reads and writes data as the visitor (lib/auth/profile.ts).
 * Resolves to UNAVAILABLE when Auth does not answer in time or fails twice in a row (the library alone would keep trying for
 * up to 30 s). After that nothing is written to the cookies any more.
 */
export async function withAuth<T>(jar: CookieJar, work: (auth: SupabaseClient['auth'], client: SupabaseClient) => Promise<T>, options: AuthOptions = {}): Promise<T | typeof UNAVAILABLE> {
  const { url, anonKey } = getSupabasePublicConfig();
  const env = options.env ?? process.env;
  const base = options.fetch ?? fetch;
  const controller = new AbortController();
  let failures = 0;
  let giveUp = () => {};
  const outage = new Promise<typeof UNAVAILABLE>((resolve) => {
    giveUp = () => {
      controller.abort();
      resolve(UNAVAILABLE);
    };
  });

  const authFetch: typeof fetch = async (input, init) => {
    const target = String(input instanceof Request ? input.url : input);
    // The library keeps using a token that is still valid after this answer.
    if (options.mayRefresh === false && target.includes('/auth/v1/token')) return Response.json({ error_code: REFRESH_REFUSED, msg: REFRESH_REFUSED }, { status: 400 });
    if (!controller.signal.aborted) {
      try {
        const response = await base(input, { ...init, cache: 'no-store', signal: controller.signal });
        if (!(await isOutage(target, response))) return response.ok && target.includes('/auth/v1/token?grant_type=pkce') ? await withoutProviderTokens(response) : response;
      } catch {
        // Counted below, like a refusal.
      }
      if (++failures >= 2) giveUp();
    }
    throw new TypeError('Auth is unavailable'); // the library keeps the session after a network error
  };

  const client = createServerClient(url, anonKey, {
    cookieOptions: sessionCookieOptions(env),
    global: { fetch: authFetch },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (cookies, headers) => {
        if (controller.signal.aborted) return;
        const wanted = cookies.filter(({ name }) => !isFlowCookie(name) || isMainFlowCookie(name));
        jar.setAll(wanted.map(({ name, value, options: { maxAge: libraryMaxAge, ...rest } }) => {
          const maxAge = isFlowCookie(name) ? FLOW_MAX_AGE : sessionCookieMaxAge(env);
          return { name, value, options: libraryMaxAge === 0 ? { ...rest, maxAge: 0 } : maxAge === undefined ? rest : { ...rest, maxAge } };
        }), headers);
      },
    },
  });

  const timer = setTimeout(giveUp, options.timeoutMs ?? SESSION_TIMEOUT_MS);
  try {
    return await Promise.race([work(client.auth, client), outage]);
  } finally {
    clearTimeout(timer);
  }
}

/** The id of the session in the cookies. Not verified: use it only to recognise a session, never to trust one. */
function sessionIdIn(cookies: { name: string; value: string }[]): string | null {
  const name = cookies.find((c) => isSessionCookie(c.name))?.name.replace(/\.\d+$/, '');
  if (!name) return null;
  const value = (key: string) => cookies.find((c) => c.name === key)?.value;
  let text = value(name) ?? '';
  if (!text) for (let i = 0, part = value(`${name}.0`); part; part = value(`${name}.${++i}`)) text += part;
  try {
    const session = JSON.parse(text.startsWith('base64-') ? stringFromBase64URL(text.slice(7)) : text) as { access_token: string };
    const claims = JSON.parse(stringFromBase64URL(session.access_token.split('.')[1])) as { session_id?: unknown };
    return typeof claims.session_id === 'string' ? claims.session_id : null;
  } catch {
    return null; // unreadable: the library cannot use it either
  }
}

const removeSessionCookies = (jar: CookieJar, env: Record<string, string | undefined>, others: CookieToSet[] = []) => jar.setAll([
  ...jar.getAll().filter((c) => isSessionCookie(c.name)).map(({ name }) => ({ name, value: '', options: { ...sessionCookieOptions(env), maxAge: 0 } })),
  ...others,
], { 'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0' });

/** Signs out this device only. The cookies go and the session is remembered as ended even if Auth fails or does not answer. */
export async function endSession(jar: CookieJar, options: AuthOptions = {}): Promise<void> {
  const env = options.env ?? process.env;
  const id = sessionIdIn(jar.getAll()); // before the library removes the cookie
  try {
    await withAuth(jar, (auth) => auth.signOut({ scope: 'local' }), options);
  } catch {
    // What matters for this device happens below.
  }
  const ended = jar.getAll().find((c) => c.name === SIGNED_OUT_COOKIE)?.value;
  removeSessionCookies(jar, env, id ? [{ name: SIGNED_OUT_COOKIE, value: withSignedOutSession(ended, id), options: signedOutCookieOptions(env) }] : []);
}

/** Who is visiting. The signature of the token is verified; what the cookie merely claims is never trusted. */
export async function readAuthState(jar: CookieJar, options: AuthOptions = {}): Promise<AuthState> {
  const cookies = jar.getAll();
  if (!cookies.some((c) => isSessionCookie(c.name))) return { status: 'guest' }; // no request to Auth at all
  const ended = signedOutSessions(cookies.find((c) => c.name === SIGNED_OUT_COOKIE)?.value);
  if (ended.length > 0 && ended.includes(sessionIdIn(cookies) ?? '')) {
    removeSessionCookies(jar, options.env ?? process.env);
    return { status: 'guest' };
  }
  let result;
  try {
    result = await withAuth(jar, (auth) => auth.getClaims(), options);
  } catch {
    result = UNAVAILABLE; // an unexpected error must not break the page
  }
  if (result === UNAVAILABLE || isAuthRetryableFetchError(result.error) || result.error?.code === REFRESH_REFUSED) {
    console.error('[resto] Auth did not answer. The visitor is shown as a guest; the session was kept.');
    return { status: 'unavailable' };
  }
  const claims = result.data?.claims;
  // Supabase's anonymous sign-ins are guests here, as in the profiles policies.
  if (!claims?.sub || claims.is_anonymous === true) return { status: 'guest' };
  return { status: 'signed-in', user: { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : '' } };
}
