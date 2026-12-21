-- Step 2 / 0001: foundation. Private schema, enums, app_environment guard table, cities and cuisines, with RLS and grants.
-- Applied with the Supabase CLI (db push), which supplies the transaction: no explicit BEGIN/COMMIT here.

-- Preflight: SECURITY DEFINER functions take their privileges from the role that creates them.
-- Abort unless the trusted owner role is running this migration.
do $$ begin
  if current_user <> 'postgres' then
    raise exception 'Run this migration as role postgres (current_user = %)', current_user;
  end if;
end $$;

-- Private schema for helper and trigger functions. Not exposed through the API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- Enums
create type public.restaurant_status as enum ('draft', 'pending_review', 'published', 'suspended');
create type public.dish_category     as enum ('Starters', 'Mains', 'Desserts', 'Drinks', 'Signature');
create type public.media_kind        as enum ('cover', 'gallery', 'logo', 'menu_image', 'dish_photo');
create type public.media_status      as enum ('staging', 'processing', 'rejected', 'published', 'removed');

-- Generic trigger functions (no table access)
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function private.validate_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'Unknown time zone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;

create function private.forbid_demo_flag_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.is_demo is distinct from old.is_demo then
    raise exception '%.is_demo cannot be changed after insert', tg_table_name using errcode = '23514';
  end if;
  return new;
end $$;

-- Environment marker. Defaults to production; only an explicit statement on the
-- development project (never a migration) sets it to development.
create table public.app_environment (
  id         smallint primary key check (id = 1),
  name       text not null default 'production' check (name in ('development', 'production')),
  updated_at timestamptz not null default now()
);
insert into public.app_environment (id, name) values (1, 'production');
alter table public.app_environment enable row level security;
-- Only the owner (postgres) may touch the marker. service_role is revoked explicitly: Supabase's default
-- privileges would otherwise grant it ALL on every new table in public, letting it flip the marker to 'development'.
revoke all on public.app_environment from public, anon, authenticated, service_role;

-- Reads app_environment on behalf of the writer (writers may lack access to it).
create function private.assert_demo_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_demo and coalesce((select e.name from public.app_environment e where e.id = 1), 'production') = 'production' then
    raise exception 'Demo data is not allowed in a production environment' using errcode = '23514';
  end if;
  return new;
end $$;

-- cities
create table public.cities (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name          text not null check (char_length(name) between 1 and 80),
  country_code  char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  lat           numeric(9,6) not null check (lat between -90 and 90),
  lng           numeric(9,6) not null check (lng between -180 and 180),
  bounds_north  numeric(9,6),
  bounds_south  numeric(9,6),
  bounds_east   numeric(9,6),
  bounds_west   numeric(9,6),
  timezone      text not null,
  is_active     boolean not null default true,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint cities_bounds_all_or_none check (
    (bounds_north is null) = (bounds_south is null)
    and (bounds_north is null) = (bounds_east is null)
    and (bounds_north is null) = (bounds_west is null)),
  constraint cities_bounds_valid check (
    bounds_north is null or (
      bounds_north > bounds_south and bounds_east > bounds_west
      and bounds_north between -90 and 90 and bounds_south between -90 and 90
      and bounds_east between -180 and 180 and bounds_west between -180 and 180))
);
create trigger cities_set_updated_at before update on public.cities
  for each row execute function private.set_updated_at();
create trigger cities_validate_timezone before insert or update of timezone on public.cities
  for each row execute function private.validate_timezone();
create trigger cities_assert_demo before insert or update of is_demo on public.cities
  for each row execute function private.assert_demo_allowed();
create trigger cities_forbid_demo_flip before update on public.cities
  for each row execute function private.forbid_demo_flag_change();

-- cuisines
create table public.cuisines (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name       text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

-- RLS, grants, policies
alter table public.cities   enable row level security;
alter table public.cuisines enable row level security;
revoke all on public.cities, public.cuisines from anon, authenticated;
grant select on public.cities, public.cuisines to anon, authenticated;
create policy cities_public_read   on public.cities   for select to anon, authenticated using (is_active);
create policy cuisines_public_read on public.cuisines for select to anon, authenticated using (true);

-- Private functions are not callable by default
revoke all on all functions in schema private from public, anon, authenticated;

-- Self-check: every public table has RLS
do $$
declare missing text;
begin
  select string_agg(c.relname, ', ') into missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if missing is not null then raise exception 'RLS missing on: %', missing; end if;
end $$;
