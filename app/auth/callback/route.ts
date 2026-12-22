import { notFound } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { ACCOUNT_PATH, isGoogleEnabled } from '@/lib/auth/config';
import { finishGoogle } from '@/lib/auth/google';
import { requestCookieJar } from '@/lib/supabase/server';

/** Where Google sends the visitor back, through Supabase. A route, because a page cannot store the new session. */
export async function GET(request: NextRequest) {
  if (!isGoogleEnabled(process.env)) notFound();
  const problem = await finishGoogle(await requestCookieJar(), request.nextUrl.searchParams);
  return new Response(null, {
    status: 303,
    headers: {
      // The empty # drops Supabase's own error text, which the browser would otherwise carry over behind a # of its own.
      Location: problem ? `/sign-in?google=${problem}#` : ACCOUNT_PATH,
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer', // the address holds a one-time code
    },
  });
}
