import type { CookieOptions } from '@supabase/ssr';
import { resolveDataSource } from '@/lib/config';

/** Sign-in settings (Step 5B-2B). Pure functions over environment variable names listed in `.env.example`. */

type Env = Record<string, string | undefined>;

/** Reading or refreshing a session may hold a page up for this long. After that the visitor is shown as a guest. */
export const SESSION_TIMEOUT_MS = 3000;
/** Sending a code waits for the mail server, and a code works only once, so these requests get more time. */
export const SIGN_IN_TIMEOUT_MS = 10_000;
/** Where every sign-in and sign-out ends. Never taken from the request, so a link cannot send people elsewhere. */
export const ACCOUNT_PATH = '/profile?tab=settings';
/** Set by middleware.ts when Auth did not answer, so the page does not wait for it a second time. */
export const AUTH_UNAVAILABLE_HEADER = 'x-resto-auth-unavailable';

/** Sign-in exists only in Supabase mode and only when it is switched on with exactly `true`. */
export function isAuthEnabled(env: Env): boolean {
  return env.RESTO_AUTH_ENABLED === 'true' && resolveDataSource(env).source === 'supabase';
}

/**
 * How long the browser keeps the session cookie, in seconds. Supabase decides how long a session lives, and the app cannot
 * read that setting, so RESTO_AUTH_SESSION_HOURS repeats it. Without a valid value the cookie ends with the browser session.
 * The library's own default (400 days) is never used.
 */
export function sessionCookieMaxAge(env: Env): number | undefined {
  const value = env.RESTO_AUTH_SESSION_HOURS?.trim() ?? '';
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) * 3600 : undefined;
}

/** HttpOnly: page scripts can never read a token. Secure everywhere except on a local development machine (plain http). */
export function sessionCookieOptions(env: Env): CookieOptions {
  return { path: '/', httpOnly: true, sameSite: 'lax', secure: env.RESTO_ENVIRONMENT?.trim().toLowerCase() !== 'development' };
}

/** Matches the session cookie, including its numbered parts. */
export const isSessionCookie = (name: string): boolean => /^sb-.+-auth-token(\.\d+)?$/.test(name);

/** Lists the sessions that were signed out in this browser, so that none of them can come back (lib/auth/session.ts). */
export const SIGNED_OUT_COOKIE = 'resto-signed-out';
const SESSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SIGNED_OUT_LIMIT = 10; // a session cookie can only return within seconds, so the latest few are plenty

export const signedOutSessions = (value: string | undefined): string[] => (value ?? '').split('.').filter((id) => SESSION_ID.test(id));

export const withSignedOutSession = (value: string | undefined, id: string): string =>
  [...signedOutSessions(value).filter((other) => other !== id), id].slice(-SIGNED_OUT_LIMIT).join('.');

/** Outlives every session cookie it guards against: without a lifetime both end with the browser session. */
export function signedOutCookieOptions(env: Env): CookieOptions {
  const maxAge = sessionCookieMaxAge(env);
  return { ...sessionCookieOptions(env), ...(maxAge === undefined ? {} : { maxAge: maxAge + 3600 }) };
}

/** The only pages that use the session. Everything else, the whole catalogue included, never waits for Auth. */
export const usesSession = (pathname: string): boolean => /^\/(profile|sign-in|auth)(\/|$)/.test(pathname);
