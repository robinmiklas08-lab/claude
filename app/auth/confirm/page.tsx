import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ConfirmLinkForm } from '@/components/auth/SignInForm';
import { confirmLink } from '@/lib/auth/actions';
import { isAuthEnabled } from '@/lib/auth/config';
import { getDataSource } from '@/lib/config';

// The address holds a one-time token, so it is never passed on to another site.
export const metadata = { title: 'Confirm sign-in — RESTO', robots: { index: false }, referrer: 'no-referrer' as const };

type Params = Promise<{ token_hash?: string | string[]; type?: string | string[] }>;

/** Opened from the email. Opening it changes nothing; the button signs in. */
export default async function ConfirmPage({ searchParams }: { searchParams: Params }) {
  if (getDataSource() === 'supabase') await connection();
  if (!isAuthEnabled(process.env)) notFound();
  const { token_hash: tokenHash, type } = await searchParams;
  const valid = typeof tokenHash === 'string' && /^[\w-]{20,200}$/.test(tokenHash) && (type === 'email' || type === 'invite');
  return (
    <div className="mx-auto flex max-w-md flex-col gap-8 py-6 md:py-12">
      <header>
        <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">Account</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight">{valid ? 'Almost there' : 'This link doesn’t work'}</h1>
        <p className="mt-3 text-muted">
          {valid ? 'Press the button to sign in on this device. If you didn’t ask for this email, close this page.' : 'It may be incomplete. Copy the whole link from the email, or ask for a new one.'}
        </p>
      </header>
      {valid && <ConfirmLinkForm confirmLink={confirmLink} tokenHash={tokenHash} type={type} />}
      <Link href="/sign-in" className="self-start text-sm text-muted underline underline-offset-4 hover:text-ink">Ask for a new code</Link>
    </div>
  );
}
