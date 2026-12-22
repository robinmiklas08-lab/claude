'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { SignInState } from '@/lib/auth/actions';

const FIELD = 'h-12 w-full rounded-full border border-ink/15 bg-canvas px-5 text-base outline-none focus:border-ink/40';
const RESEND_SECONDS = 60; // Supabase sends one email a minute to an address

type SignInAction = (previous: SignInState, form: FormData) => Promise<SignInState>;

function Problem({ children }: { children?: string | null }) {
  return <p id="sign-in-error" role="alert" className="text-sm text-accentText empty:hidden">{children}</p>;
}

interface Google {
  signIn: () => Promise<void>;
  problem: string | null;
}

/** A plain form without a busy state: the visitor may come back from Google with the browser's Back button. */
function GoogleSignIn({ signIn, problem }: Google) {
  return (
    <form action={signIn} className="flex flex-col gap-4">
      {problem && <p role="alert" className="text-sm text-accentText">{problem}</p>}
      <Button type="submit" variant="outline">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        Continue with Google
      </Button>
      <p className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-ink/15 after:h-px after:flex-1 after:bg-ink/15">or</p>
    </form>
  );
}

/** The server actions arrive as props, so no server code is ever imported here. */
export function SignInForm({ requestCode, confirmCode, google }: { requestCode: SignInAction; confirmCode: SignInAction; google?: Google }) {
  const [state, dispatch, pending] = useActionState(
    (previous: SignInState, { action, form }: { action: 'request' | 'confirm' | 'restart'; form: FormData }) => {
      if (action === 'restart') return Promise.resolve<SignInState>({ step: 'email', email: previous.email, sent: previous.sent });
      return action === 'request' ? requestCode(previous, form) : confirmCode(previous, form);
    },
    { step: 'email', email: '', sent: 0 },
  );
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (state.sent === 0) return;
    setWait(RESEND_SECONDS);
    const timer = setInterval(() => setWait((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [state.sent]);

  const run = (action: 'request' | 'confirm' | 'restart', form = new FormData()) => startTransition(() => dispatch({ action, form }));
  const resend = () => {
    const form = new FormData();
    form.set('email', state.email);
    run('request', form);
  };

  if (state.step === 'email') {
    const form = (
      <form
        key="email"
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          run('request', new FormData(e.currentTarget));
        }}
      >
        <label className="flex flex-col gap-2 text-sm font-medium">
          Email address
          <input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={state.email}
            aria-invalid={Boolean(state.error)}
            aria-describedby="sign-in-error"
            className={FIELD}
          />
        </label>
        <Problem>{state.error}</Problem>
        <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Email me a code'}</Button>
      </form>
    );
    return google ? <div className="flex flex-col gap-4"><GoogleSignIn {...google} />{form}</div> : form;
  }

  return (
    <form
      key="code"
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run('confirm', new FormData(e.currentTarget));
      }}
    >
      <p role="status" className="text-sm text-muted">
        If <span className="break-all font-medium text-ink">{state.email}</span> has an account, an email with a code and a link is on its way.
        Nothing after a few minutes? Check your spam folder or try again later.
      </p>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Code from the email
        <input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-invalid={Boolean(state.error)}
          aria-describedby="sign-in-error"
          className={FIELD}
        />
      </label>
      <Problem>{state.error}</Problem>
      <Button type="submit" disabled={pending}>{pending ? 'Checking…' : 'Sign in'}</Button>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" disabled={pending || wait > 0} onClick={resend}>
          {wait > 0 ? `New code in ${wait} s` : 'Send a new code'}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run('restart')}>Use another email</Button>
      </div>
    </form>
  );
}

/** Uses the link up only when the button is pressed. */
export function ConfirmLinkForm({
  confirmLink,
  tokenHash,
  type,
}: {
  confirmLink: (previous: string | null, form: FormData) => Promise<string | null>;
  tokenHash: string;
  type: 'email' | 'invite';
}) {
  const [error, action, pending] = useActionState(confirmLink, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <Problem>{error}</Problem>
      <Button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}
