import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Step 1 stub. Passes every request through unchanged.
 *
 * Session refresh for Supabase Auth is added in Step 5, gated on
 * RESTO_DATA_SOURCE. Until then this must stay a no-op so the guest
 * experience is untouched.
 */
export function middleware(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  // Skip static assets and image optimisation.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
