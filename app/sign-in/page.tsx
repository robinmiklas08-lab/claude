import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { SignInForm } from '@/components/auth/SignInForm';
import { confirmCode, requestCode } from '@/lib/auth/actions';
import { ACCOUNT_PATH } from '@/lib/auth/config';
import { getDataSource } from '@/lib/config';
import { getAuthState } from '@/lib/supabase/server';

export const metadata = { title: 'Sign in — RESTO', robots: { index: false } };

export default async function SignInPage() {
  // The switch is read when the server runs, never while it is built. Demo mode stays static.
  if (getDataSource() === 'supabase') await connection();
  const auth = await getAuthState();
  if (!auth) notFound();
  if (auth.status === 'signed-in') redirect(ACCOUNT_PATH);
  return (
    <div className="mx-auto flex max-w-md flex-col gap-8 py-6 md:py-12">
      <header>
        <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">Account</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight">Sign in</h1>
        <p className="mt-3 text-muted">No password needed: we email you a code. RESTO accounts are by invitation for now.</p>
      </header>
      <SignInForm requestCode={requestCode} confirmCode={confirmCode} />
    </div>
  );
}
