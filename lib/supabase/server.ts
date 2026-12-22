import 'server-only';
import { cookies, headers } from 'next/headers';
import { AUTH_UNAVAILABLE_HEADER, isAuthEnabled } from '@/lib/auth/config';
import { readAuthState, type AuthState, type CookieJar } from '@/lib/auth/session';

/** The visitor's cookies, for pages (read only) and server actions (read and write). */
export async function requestCookieJar(): Promise<CookieJar> {
  const store = await cookies();
  return {
    getAll: () => store.getAll(),
    setAll(cookiesToSet) {
      try {
        for (const { name, value, options } of cookiesToSet) store.set(name, value, options);
      } catch {
        // Called while a page renders, where cookies are read-only. middleware.ts has already refreshed the session.
      }
    },
  };
}

/** The visitor's sign-in state, or null when sign-in is switched off (always so in demo mode). */
export async function getAuthState(): Promise<AuthState | null> {
  if (!isAuthEnabled(process.env)) return null;
  if ((await headers()).has(AUTH_UNAVAILABLE_HEADER)) return { status: 'unavailable' };
  return readAuthState(await requestCookieJar(), { mayRefresh: false });
}
