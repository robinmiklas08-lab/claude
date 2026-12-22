-- Step 5B-2A / 0004: profiles. One private profile per signed-in account, with RLS and grants.
-- Applied with the Supabase CLI (db push), which supplies the transaction: no explicit BEGIN/COMMIT here.
--
-- * The app creates the row at the first sign-in, as the signed-in user. There is no trigger on auth.users, so a
--   problem with a profile can never block a sign-up.
-- * The owner comes from the verified session: auth_user_id defaults to auth.uid(), API roles may not write the column,
--   and RLS compares it with auth.uid() again.
-- * Only the owner can read or change a profile. Guests (anon) and anonymous sign-ins have no access at all.
-- * Deleting the auth account deletes the profile. Nothing refers to profiles yet; decide what happens to content
--   (for example reviews) before a table does.
-- * restaurants.published_by, restaurant_media.uploaded_by and approved_by stay without a foreign key: the catalogue
--   tables are not changed here.

-- Preflight: the same owner rule as 0001, and Supabase Auth must exist.
do $$ begin
  if current_user <> 'postgres' then
    raise exception 'Run this migration as role postgres (current_user = %)', current_user;
  end if;
  if to_regclass('auth.users') is null or to_regprocedure('auth.uid()') is null or to_regprocedure('auth.jwt()') is null then
    raise exception 'Supabase Auth (auth.users, auth.uid(), auth.jwt()) is missing';
  end if;
end $$;

-- Trims what people type and lower-cases the handle. The checks on the table decide what is allowed.
-- "C" folds ASCII only, so a look-alike letter is never turned into an ordinary one.
create function private.normalize_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.handle       := lower(btrim(new.handle) collate "C");
  new.display_name := btrim(new.display_name);
  new.bio          := nullif(btrim(new.bio), '');
  return new;
end $$;

-- A profile never moves to another account. API roles lack the privilege anyway; this also stops the table owner.
create function private.forbid_profile_identity_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'profiles.id and profiles.auth_user_id cannot be changed' using errcode = '23514';
  end if;
  return new;
end $$;

create table public.profiles (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null default auth.uid(),
  handle       text not null,
  display_name text not null,
  bio          text,
  city_id      uuid references public.cities(id) on delete set null,
  hue          smallint not null default 30 check (hue between 0 and 360),
  locale       text not null default 'et' check (locale in ('et', 'en')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_auth_user_id_key unique (auth_user_id),
  constraint profiles_auth_user_id_fkey foreign key (auth_user_id) references auth.users(id) on delete cascade,
  constraint profiles_handle_key unique (handle),
  -- 3-30 characters: a-z, 0-9, dot and underscore; no separator first, last or twice in a row
  constraint profiles_handle_format check (
    char_length(handle) between 3 and 30 and handle ~ '^[a-z0-9]+([._][a-z0-9]+)*$'),
  -- Separators are ignored, so "ad.min" is reserved as well
  constraint profiles_handle_not_reserved check (replace(replace(handle, '.', ''), '_', '') <> all (array[
    'resto', 'restoapp', 'restoee', 'restoadmin', 'restohelp', 'restoofficial', 'restosupport', 'restoteam',
    'admin', 'administrator', 'moderator', 'mod', 'root', 'system', 'staff', 'team', 'official', 'owner', 'security',
    'support', 'help', 'info', 'contact', 'abuse', 'postmaster', 'webmaster', 'noreply', 'abi', 'tugi',
    'api', 'auth', 'login', 'logout', 'signin', 'signup', 'signout', 'register', 'account', 'settings', 'konto', 'seaded',
    'user', 'users', 'profile', 'profiles', 'guest', 'member', 'anonymous', 'deleted', 'everyone', 'all', 'kasutaja',
    'null', 'undefined', 'demo', 'test',
    'discover', 'search', 'feed', 'rewards', 'restaurant', 'restaurants', 'restoran', 'restoranid', 'dish', 'dishes', 'business',
    'about', 'terms', 'privacy', 'legal', 'billing', 'payments'])),
  -- 1-50 characters, at least one of them visible, no control or text-direction characters
  constraint profiles_display_name_valid check (
    char_length(display_name) between 1 and 50
    and display_name ~ '[^\s\u00A0\u00AD\u115F\u1160\u2000-\u200F\u2028\u2029\u202F\u205F\u2800\u3000\u3164\uFE0E\uFE0F\uFEFF\uFFA0]'
    and display_name !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]'),
  -- Up to 300 characters; line breaks are allowed
  constraint profiles_bio_valid check (
    char_length(bio) between 1 and 300
    and bio !~ '[\u0001-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]')
);
create index profiles_city_id_idx on public.profiles (city_id);

create trigger profiles_normalize before insert or update on public.profiles
  for each row execute function private.normalize_profile();
create trigger profiles_forbid_identity_change before update on public.profiles
  for each row execute function private.forbid_profile_identity_change();
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- RLS, grants, policies
alter table public.profiles enable row level security;
-- service_role is revoked explicitly: default privileges may have granted it ALL, and nothing needs it yet.
revoke all on public.profiles from public, anon, authenticated, service_role;
-- Not granted on purpose: auth_user_id (any write), a change of handle (locked for now), and DELETE.
grant select (id, handle, display_name, bio, city_id, hue, locale, created_at, updated_at) on public.profiles to authenticated;
grant insert (handle, display_name, bio, city_id, hue, locale) on public.profiles to authenticated;
grant update (display_name, bio, city_id, hue, locale) on public.profiles to authenticated;

create policy profiles_own_read on public.profiles for select to authenticated
  using ((select auth.uid()) = auth_user_id);
create policy profiles_own_insert on public.profiles for insert to authenticated
  with check ((select auth.uid()) = auth_user_id);
create policy profiles_own_update on public.profiles for update to authenticated
  using ((select auth.uid()) = auth_user_id) with check ((select auth.uid()) = auth_user_id);
-- Supabase's anonymous sign-ins also use the role authenticated. They are guests here.
create policy profiles_no_anonymous on public.profiles as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false))
  with check (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

revoke all on function private.normalize_profile(), private.forbid_profile_identity_change() from public, anon, authenticated;

-- Final audit. Any finding aborts and rolls back the migration.
do $$
declare problem text;
begin
  -- 1. RLS on every public table
  select string_agg(c.relname, ', ') into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if problem is not null then raise exception 'RLS missing on: %', problem; end if;

  -- 2. Table-level privileges: nobody but the owner on profiles; SELECT only for API roles elsewhere
  select string_agg(distinct c.relname || ':' || a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ') into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and c.relkind in ('r', 'p') and a.grantee <> c.relowner
    and (c.relname = 'profiles'
         or ((a.grantee = 0 or r.rolname in ('anon', 'authenticated')) and a.privilege_type <> 'SELECT'));
  if problem is not null then raise exception 'Unexpected table privileges: %', problem; end if;

  -- 3. Column-level privileges: only authenticated on profiles, never a write of auth_user_id; SELECT only elsewhere
  select string_agg(distinct c.relname || '.' || att.attname || ':' || a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ')
  into problem
  from pg_attribute att
  join pg_class c on c.oid = att.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(att.attacl) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and att.attacl is not null and a.grantee <> c.relowner
    and case when c.relname = 'profiles'
             then r.rolname is distinct from 'authenticated' or att.attname = 'auth_user_id'
                  or a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE')
             else (a.grantee = 0 or r.rolname in ('anon', 'authenticated')) and a.privilege_type <> 'SELECT' end;
  if problem is not null then raise exception 'Unexpected column privileges: %', problem; end if;

  -- 4. The new functions run with the caller's rights, pin an empty search_path and cannot be called by API roles
  select string_agg(p.proname, ', ') into problem
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('normalize_profile', 'forbid_profile_identity_change')
    and (p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'], false)
         or has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  if problem is not null then raise exception 'Unsafe profile functions: %', problem; end if;
end $$;
