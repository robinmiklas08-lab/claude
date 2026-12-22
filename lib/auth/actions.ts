'use server';

import { redirect } from 'next/navigation';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { ACCOUNT_PATH, isAuthEnabled, isGoogleEnabled, SIGN_IN_TIMEOUT_MS } from '@/lib/auth/config';
import { startGoogle } from '@/lib/auth/google';
import { saveOwnProfile, type SaveResult } from '@/lib/auth/profile';
import { endSession, readAuthState, UNAVAILABLE, withAuth } from '@/lib/auth/session';
import { readProfileForm, type Profile, type ProfileErrors } from '@/lib/profile';
import { requestCookieJar } from '@/lib/supabase/server';

/**
 * Sign-in by e-mail (Step 5B-2B) or with Google (Step 5B-2C), sign-out, and the visitor's own profile (Step 5B-2D).
 * Nothing here logs an address, a code, a token or a profile.
 */

export interface SignInState {
  step: 'email' | 'code';
  email: string;
  error?: string;
  /** Changes with every code that is requested, so the form can restart its waiting time. */
  sent: number;
}

const UNAVAILABLE_TEXT = 'Sign-in isn’t available right now. Please try again in a moment.';
const TOO_MANY_TEXT = 'Too many attempts. Please wait a few minutes and try again.';

function requireAuth() {
  if (!isAuthEnabled(process.env)) throw new Error('Sign-in is switched off.');
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

/** Sends a code and a link. The answer is the same for every address, so nobody can find out who has an account. */
export async function requestCode(previous: SignInState, form: FormData): Promise<SignInState> {
  requireAuth();
  const email = text(form, 'email').toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ...previous, step: 'email', email, error: 'Enter a valid email address.' };
  }
  // No account is ever created here. Nothing is written to the cookies: that would tell known and unknown addresses apart.
  const result = await withAuth(
    { getAll: () => [], setAll: () => {} },
    (auth) => auth.signInWithOtp({ email, options: { shouldCreateUser: false } }),
    { timeoutMs: SIGN_IN_TIMEOUT_MS },
  );
  if (result === UNAVAILABLE || isAuthRetryableFetchError(result.error)) return { ...previous, email, error: UNAVAILABLE_TEXT };
  if (result.error?.code === 'over_request_rate_limit') return { ...previous, email, error: TOO_MANY_TEXT };
  if (result.error) console.error(`[resto] No sign-in email was sent (${result.error.code ?? 'unknown reason'}).`);
  return { step: 'code', email, sent: previous.sent + 1 };
}

type Proof = { email: string; token: string; type: 'email' } | { token_hash: string; type: 'email' | 'invite' };

/** Returns what went wrong, or null when the visitor is signed in. */
async function signInWith(proof: Proof, refused: string): Promise<string | null> {
  const result = await withAuth(await requestCookieJar(), (auth) => auth.verifyOtp(proof), { timeoutMs: SIGN_IN_TIMEOUT_MS });
  if (result === UNAVAILABLE || isAuthRetryableFetchError(result.error)) return UNAVAILABLE_TEXT;
  if (result.error?.status === 429) return TOO_MANY_TEXT;
  return result.error || !result.data.session ? refused : null;
}

export async function confirmCode(previous: SignInState, form: FormData): Promise<SignInState> {
  requireAuth();
  const token = text(form, 'code').replace(/\s/g, '');
  const refused = 'That code is wrong or has expired. Check the latest email or ask for a new code.';
  const error = /^\d{6,10}$/.test(token) ? await signInWith({ email: previous.email, token, type: 'email' }, refused) : 'Enter the code from the email. It has only digits.';
  if (error) return { ...previous, error };
  redirect(ACCOUNT_PATH);
}

/** The link in the email opens a page with a button, and only the button uses it up: mail scanners open links too. */
export async function confirmLink(_previous: string | null, form: FormData): Promise<string | null> {
  requireAuth();
  const type = text(form, 'type') === 'invite' ? 'invite' : 'email';
  const error = await signInWith({ token_hash: text(form, 'token_hash'), type }, 'This link has expired or was already used. Ask for a new one.');
  if (error) return error;
  redirect(ACCOUNT_PATH);
}

/** Sends the browser to Google by way of Supabase; it comes back to app/auth/callback. An action, so no other site can start it. */
export async function signInWithGoogle(): Promise<void> {
  requireAuth();
  if (!isGoogleEnabled(process.env)) throw new Error('Sign-in with Google is switched off.');
  redirect((await startGoogle(await requestCookieJar())) ?? '/sign-in?google=unavailable');
}

/** Signs out this device only. It works even when Auth is down, and a late answer to another tab cannot undo it. */
export async function signOut(): Promise<void> {
  requireAuth();
  await endSession(await requestCookieJar());
  redirect(ACCOUNT_PATH);
}

export interface ProfileFormState {
  errors: ProfileErrors;
  /** `existed`: another tab or an earlier try had already created the profile, so that one is shown. */
  saved: { profile: Profile; existed: boolean } | null;
}

const SIGNED_OUT: ProfileErrors = { form: 'You’re signed out. Copy your text if you need it, then sign in again.' };
const PROFILE_ERRORS: Record<Exclude<SaveResult['status'], 'saved' | 'exists'>, ProfileErrors> = {
  taken: { handle: 'That username is taken.' },
  reserved: { handle: 'That username isn’t available.' },
  city: { city: 'That city isn’t available any more. Choose another one.' },
  'signed-out': SIGNED_OUT,
  missing: { form: 'We can’t find your profile any more. Reload the page.' },
  unavailable: { form: 'We couldn’t save your profile right now. Your text is still here: try again in a moment.' },
};

async function saveProfile(form: FormData, create: boolean): Promise<ProfileFormState> {
  const refuse = (errors: ProfileErrors): ProfileFormState => ({ errors, saved: null });
  const jar = await requestCookieJar();
  const visitor = await readAuthState(jar);
  if (visitor.status === 'unavailable') return refuse(PROFILE_ERRORS.unavailable);
  if (visitor.status === 'guest') return refuse(SIGNED_OUT);
  // Another tab may have signed in to a different account since this form was opened. Its profile must not get this text.
  if (visitor.user.id !== text(form, 'account')) return refuse({ form: 'You’re now signed in to a different account, so nothing was saved. Reload the page.' });
  const { values, errors } = readProfileForm(form, create);
  if (Object.keys(errors).length > 0) return refuse(errors);
  const result = await saveOwnProfile(jar, values);
  return 'profile' in result ? { errors: {}, saved: { profile: result.profile, existed: result.status === 'exists' } } : refuse(PROFILE_ERRORS[result.status]);
}

/** Creates the visitor's own profile. The username cannot be changed afterwards. */
export async function createProfile(_previous: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  requireAuth();
  return saveProfile(form, true);
}

export async function updateProfile(_previous: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  requireAuth();
  return saveProfile(form, false);
}
