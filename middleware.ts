import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { AUTH_UNAVAILABLE_HEADER, isAuthEnabled, isSessionCookie, usesSession } from '@/lib/auth/config';
import { readAuthState, type CookieToSet } from '@/lib/auth/session';

/**
 * Refreshes the Supabase session, because a page cannot write cookies while it renders. Only for a visitor with a session
 * cookie, only on the pages that use it, and only when sign-in is switched on. Every other request passes through unchanged,
 * except that it cannot bring the header that this file sets when Auth does not answer.
 *
 * Keep this file even without sign-in: the build mode lock (instrumentation.ts) also runs here.
 */
export async function middleware(request: NextRequest) {
  if (!isAuthEnabled(process.env) || !usesSession(request.nextUrl.pathname) || !request.cookies.getAll().some((c) => isSessionCookie(c.name))) {
    if (!request.headers.has(AUTH_UNAVAILABLE_HEADER)) return NextResponse.next();
    // After a sign-out Next.js itself asks for the next page, with the headers of the request before. A visitor can send it too.
    const headers = new Headers(request.headers);
    headers.delete(AUTH_UNAVAILABLE_HEADER);
    return NextResponse.next({ request: { headers } });
  }

  const changed: CookieToSet[] = [];
  const noStore: Record<string, string> = {};
  const state = await readAuthState({
    getAll: () => request.cookies.getAll(),
    setAll(cookies, headers) {
      for (const { name, value, options } of cookies) {
        // The page that renders next must see the new session too.
        if (options.maxAge === 0) request.cookies.delete(name);
        else request.cookies.set(name, value);
      }
      changed.push(...cookies);
      Object.assign(noStore, headers);
    },
  });

  const headers = new Headers(request.headers);
  headers.delete(AUTH_UNAVAILABLE_HEADER);
  if (state.status === 'unavailable') headers.set(AUTH_UNAVAILABLE_HEADER, '1');
  const response = NextResponse.next({ request: { headers } });
  for (const { name, value, options } of changed) response.cookies.set(name, value, options);
  for (const [name, value] of Object.entries(noStore)) response.headers.set(name, value);
  return response;
}

export const config = {
  // Skip static assets and image optimisation.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
