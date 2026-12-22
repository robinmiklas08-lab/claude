/**
 * Profile rules (Step 5B-2D). Pure and safe for the browser. The database has the last word: these patterns repeat the checks of
 * migration 0004, and tests/unit/schema-contract.spec.ts compares them. Reserved usernames are listed only in the migration.
 */

export interface Profile {
  handle: string;
  name: string;
  bio: string | null;
  hue: number;
  city: { slug: string; name: string } | null;
  /** The chosen city is no longer offered. It is kept until the owner picks another one. */
  cityUnlisted: boolean;
}

/** `none` only after the database has said so. Anything uncertain is `unavailable`, so nobody is asked to create a second profile. */
export type ProfileState = { status: 'ready'; profile: Profile } | { status: 'none' } | { status: 'unavailable' };

export type ProfileField = 'name' | 'handle' | 'city' | 'bio';
export type ProfileErrors = Partial<Record<ProfileField | 'form', string>>;

export interface ProfileValues {
  name: string;
  /** Null when an existing profile is changed: the username is locked. */
  handle: string | null;
  /** Null: no city. Undefined: leave the stored one alone. */
  citySlug: string | null | undefined;
  bio: string | null;
}

export const HANDLE_PATTERN = /^[a-z0-9]+([._][a-z0-9]+)*$/;
export const NAME_VISIBLE = /[^\s\u00A0\u00AD\u115F\u1160\u2000-\u200F\u2028\u2029\u202F\u205F\u2800\u3000\u3164\uFE0E\uFE0F\uFEFF\uFFA0]/;
export const NAME_FORBIDDEN = /[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/;
export const BIO_FORBIDDEN = /[\u0001-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;
export const LIMITS = { handleMin: 3, handleMax: 30, name: 50, bio: 300 } as const;
/** The value of the city field that means "leave it as it is". Not a possible slug. */
export const KEEP_CITY = '*';

/** Characters as PostgreSQL counts them; `.length` counts an emoji twice. */
const count = (text: string) => [...text].length;
/** PostgreSQL cannot store a zero byte at all, so no check there mentions it. */
const unstorable = (text: string) => text.includes('\0');

export function readProfileForm(form: FormData, create: boolean): { values: ProfileValues; errors: ProfileErrors } {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : ''; // a form sends every line break as two characters
  };
  const errors: ProfileErrors = {};

  const name = text('name');
  if (!NAME_VISIBLE.test(name)) errors.name = 'Enter your name.';
  else if (count(name) > LIMITS.name) errors.name = `Use at most ${LIMITS.name} characters.`;
  else if (NAME_FORBIDDEN.test(name) || unstorable(name)) errors.name = 'Your name contains a character that can’t be used.';

  let handle: string | null = null;
  if (create) {
    // ASCII letters only, like the database: toLowerCase() would turn some look-alike letters into ordinary ones.
    handle = text('handle').replace(/^@/, '').replace(/[A-Z]/g, (letter) => letter.toLowerCase());
    if (handle.length < LIMITS.handleMin || handle.length > LIMITS.handleMax) errors.handle = `Use ${LIMITS.handleMin} to ${LIMITS.handleMax} characters.`;
    else if (!HANDLE_PATTERN.test(handle)) errors.handle = 'Use only a–z, 0–9, dots and underscores. A dot or underscore can’t come first, last or twice in a row.';
  }

  const city = text('city');
  if (city !== '' && city !== KEEP_CITY && !/^[a-z0-9-]{1,80}$/.test(city)) errors.city = 'Choose a city from the list.';

  const bio = text('bio');
  if (count(bio) > LIMITS.bio) errors.bio = `Use at most ${LIMITS.bio} characters. You have ${count(bio)}.`;
  else if (BIO_FORBIDDEN.test(bio) || unstorable(bio)) errors.bio = 'Your bio contains a character that can’t be used.';

  return { values: { name, handle, citySlug: city === KEEP_CITY ? undefined : city || null, bio: bio || null }, errors };
}
