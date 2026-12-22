'use client';

import { startTransition, useActionState, useEffect, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import type { ProfileFormState } from '@/lib/auth/actions';
import { cn } from '@/lib/cn';
import { KEEP_CITY, LIMITS, type Profile, type ProfileField } from '@/lib/profile';
import type { City } from '@/lib/types';

export type ProfileAction = (previous: ProfileFormState, form: FormData) => Promise<ProfileFormState>;

const FIELD = 'w-full border border-ink/15 bg-canvas px-5 text-base font-normal outline-none focus:border-ink/40';
const LINE = `${FIELD} h-12 rounded-full`;

/** Sets up a profile (`profile` is null) or changes it. The action arrives as a prop, so no server code is imported here. */
export function ProfileForm({ profile, userId, cities, action, onSaved, onCancel }: {
  profile: Profile | null;
  /** The account that this form was opened for. The server refuses to save it to any other. */
  userId: string;
  cities: City[];
  action: ProfileAction;
  onSaved: (profile: Profile, existed: boolean) => void;
  onCancel?: () => void;
}) {
  const [state, submit, pending] = useActionState(async (previous: ProfileFormState, form: FormData): Promise<ProfileFormState> => {
    try {
      return await action(previous, form);
    } catch {
      // No connection, for example. An uncaught error would replace the page, and with it the text.
      return { errors: { form: 'We couldn’t save your profile. Check your connection and try again.' }, saved: null };
    }
  }, { errors: {}, saved: null });

  useEffect(() => {
    if (state.saved) onSaved(state.saved.profile, state.saved.existed);
    // Once for every answer of the server, not whenever the parent renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const described = (field: ProfileField, hint = false) => ({
    id: `profile-${field}`,
    name: field,
    'aria-invalid': Boolean(state.errors[field]),
    'aria-describedby': cn(`profile-${field}-error`, hint && `profile-${field}-hint`),
  });

  return (
    <section aria-labelledby="profile-form-title" className="rounded-3xl bg-card p-5 md:p-6">
      <h1 id="profile-form-title" className="font-serif text-3xl">{profile ? 'Edit profile' : 'Set up your profile'}</h1>
      <p className="mt-2 text-sm text-muted">Only you can see your profile for now.</p>
      <form
        method="post"
        noValidate
        className="mt-6 grid gap-5 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          startTransition(() => submit(form));
        }}
      >
        <input type="hidden" name="account" value={userId} />
        <Field label="Name" field="name" error={state.errors.name}>
          <input {...described('name')} autoComplete="name" autoFocus={Boolean(profile)} defaultValue={profile?.name} className={LINE} />
        </Field>
        {profile ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="font-medium">Username</p>
            <p className="flex min-h-12 items-center break-all text-base">@{profile.handle}</p>
            <p className="text-xs text-muted">Your username can’t be changed.</p>
          </div>
        ) : (
          <Field
            label="Username"
            field="handle"
            error={state.errors.handle}
            hint={`${LIMITS.handleMin}–${LIMITS.handleMax} characters: a–z, 0–9, dots and underscores. You can’t change it later.`}
          >
            <input {...described('handle', true)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={LINE} />
          </Field>
        )}
        <Field label="City (optional)" field="city" error={state.errors.city}>
          <select {...described('city')} defaultValue={profile?.cityUnlisted ? KEEP_CITY : profile?.city?.slug ?? ''} className={LINE}>
            <option value="">No city</option>
            {profile?.cityUnlisted && <option value={KEEP_CITY}>Current city (no longer listed)</option>}
            {cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Bio (optional)" field="bio" error={state.errors.bio} hint={`Up to ${LIMITS.bio} characters.`}>
          <textarea {...described('bio', true)} rows={4} defaultValue={profile?.bio ?? ''} className={`${FIELD} rounded-3xl py-3`} />
        </Field>
        <div className="flex flex-col gap-3 md:col-span-2">
          <p role="alert" className="text-sm text-accentText empty:hidden">{state.errors.form}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : profile ? 'Save changes' : 'Create profile'}</Button>
            {onCancel && <Button variant="ghost" disabled={pending} onClick={onCancel}>Cancel</Button>}
          </div>
        </div>
      </form>
    </section>
  );
}

function Field({ label, field, error, hint, children }: { label: string; field: ProfileField; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={`profile-${field}`} className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p id={`profile-${field}-hint`} className="text-xs text-muted">{hint}</p>}
      <p id={`profile-${field}-error`} role="alert" className="text-sm text-accentText empty:hidden">{error}</p>
    </div>
  );
}
