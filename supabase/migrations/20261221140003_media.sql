-- Step 2 / 0003: restaurant_media, with RLS and grants, followed by the final security audit of Step 2.
-- Applied with the Supabase CLI (db push), which supplies the transaction: no explicit BEGIN/COMMIT here.

-- Preflight: SECURITY DEFINER functions take their privileges from the role that creates them.
-- Abort unless the trusted owner role is running this migration.
do $$ begin
  if current_user <> 'postgres' then
    raise exception 'Run this migration as role postgres (current_user = %)', current_user;
  end if;
end $$;

create function private.check_media_demo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare parent_is_demo boolean;
begin
  select r.is_demo into parent_is_demo from public.restaurants r where r.id = new.restaurant_id;
  if parent_is_demo is distinct from new.is_demo then
    raise exception 'Media is_demo must match its restaurant' using errcode = '23514';
  end if;
  return new;
end $$;

create table public.restaurant_media (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  dish_id       uuid,
  kind          public.media_kind not null,
  status        public.media_status not null default 'staging',
  staging_path  text,
  public_path   text,
  external_url  text check (external_url ~ '^https://([A-Za-z0-9\u00a1-\uffff]([A-Za-z0-9\u00a1-\uffff-]{0,61}[A-Za-z0-9\u00a1-\uffff])?\.)+([A-Za-z\u00a1-\uffff]{2,63}|xn--[A-Za-z0-9-]{1,59})(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?([/?#][^[:space:][:cntrl:]]*)?$' and char_length(external_url) <= 2048),
  mime_type     text,
  bytes         int check (bytes > 0),
  width         int check (width > 0),
  height        int check (height > 0),
  variants      jsonb not null default '{}',
  alt_text      text check (char_length(alt_text) <= 200),
  position      smallint not null default 0 check (position >= 0),
  uploaded_by   uuid,  -- FK to profiles added in migration 0004
  approved_by   uuid,  -- FK to profiles added in migration 0004
  approved_at   timestamptz,
  removed_at    timestamptz,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint restaurant_media_dish_fk foreign key (dish_id, restaurant_id)
    references public.dishes (id, restaurant_id),
  constraint restaurant_media_dish_photo check ((kind = 'dish_photo') = (dish_id is not null)),
  constraint restaurant_media_published_has_location check (
    status <> 'published' or public_path is not null or external_url is not null),
  constraint restaurant_media_demo_only_external check (external_url is null or is_demo),
  constraint restaurant_media_removed_consistent check (
    (status = 'removed') = (removed_at is not null))
);
create index restaurant_media_restaurant_idx on public.restaurant_media (restaurant_id, kind, position);
create index restaurant_media_dish_idx       on public.restaurant_media (dish_id, position) where dish_id is not null;

create trigger restaurant_media_set_updated_at before update on public.restaurant_media
  for each row execute function private.set_updated_at();
create trigger restaurant_media_assert_demo before insert or update of is_demo on public.restaurant_media
  for each row execute function private.assert_demo_allowed();
create trigger restaurant_media_forbid_demo_flip before update on public.restaurant_media
  for each row execute function private.forbid_demo_flag_change();
create trigger restaurant_media_forbid_restaurant_change before update on public.restaurant_media
  for each row execute function private.forbid_restaurant_change();
create trigger restaurant_media_demo_consistency before insert on public.restaurant_media
  for each row execute function private.check_media_demo();

alter table public.restaurant_media enable row level security;
revoke all on public.restaurant_media from anon, authenticated;
grant select (id, restaurant_id, dish_id, kind, public_path, external_url, alt_text, position,
  width, height, variants, is_demo)
  on public.restaurant_media to anon, authenticated;
create policy restaurant_media_public_read on public.restaurant_media for select to anon, authenticated
  using (status = 'published'
         and private.restaurant_is_public(restaurant_id)
         and (dish_id is null or private.dish_is_public(dish_id)));

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.restaurant_is_public(uuid), private.dish_is_public(uuid) to anon, authenticated;

-- Final audit. Reads the ACLs directly (pg_class.relacl etc.), so it does not depend on which
-- roles the migration user is a member of. Any finding aborts and rolls back the migration.
do $$
declare problem text;
begin
  -- 1. RLS on every public table
  select string_agg(c.relname, ', ') into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if problem is not null then raise exception 'RLS missing on: %', problem; end if;

  -- 2. Table-level privileges for PUBLIC, anon and authenticated: SELECT only
  select string_agg(distinct c.relname || ':' || a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ')
  into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and (a.grantee = 0 or r.rolname in ('anon', 'authenticated'))
    and a.privilege_type <> 'SELECT';
  if problem is not null then raise exception 'Unexpected table privileges: %', problem; end if;

  -- 2b. app_environment: nobody except its owner has any privilege (this includes PUBLIC, anon,
  --     authenticated and service_role, and any other role that default privileges might have granted)
  select string_agg(distinct a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ') into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and c.relname = 'app_environment'
    and a.grantee <> c.relowner;
  if problem is not null then raise exception 'app_environment must be accessible to its owner only: %', problem; end if;

  -- 2c. no column-level privilege on app_environment for anyone
  select string_agg(distinct att.attname || ':' || a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ') into problem
  from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(att.attacl) a left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and c.relname = 'app_environment' and att.attacl is not null and a.grantee <> c.relowner;
  if problem is not null then raise exception 'app_environment has column privileges: %', problem; end if;

  -- 3. Column-level privileges for PUBLIC, anon and authenticated: SELECT only
  select string_agg(distinct c.relname || '.' || att.attname || ':' || a.privilege_type || ':' || coalesce(r.rolname, 'PUBLIC'), ', ')
  into problem
  from pg_attribute att
  join pg_class c on c.oid = att.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(att.attacl) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'public' and att.attacl is not null
    and (a.grantee = 0 or r.rolname in ('anon', 'authenticated'))
    and a.privilege_type <> 'SELECT';
  if problem is not null then raise exception 'Unexpected column privileges: %', problem; end if;

  -- 4. No functions in public (they would be callable through the Data API)
  select string_agg(p.proname, ', ') into problem
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f';
  if problem is not null then raise exception 'Unexpected functions in public: %', problem; end if;

  -- 5. Functions in private: PUBLIC, anon and authenticated may execute only the two policy helpers
  select string_agg(distinct p.proname || ':' || coalesce(r.rolname, 'PUBLIC'), ', ') into problem
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'private' and a.privilege_type = 'EXECUTE'
    and (a.grantee = 0 or r.rolname in ('anon', 'authenticated'))
    and p.proname not in ('restaurant_is_public', 'dish_is_public');
  if problem is not null then raise exception 'Unexpected EXECUTE on private functions: %', problem; end if;

  -- 6. Every SECURITY DEFINER function pins an empty search_path
  select string_agg(p.proname, ', ') into problem
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=""'], false);
  if problem is not null then raise exception 'SECURITY DEFINER without fixed search_path: %', problem; end if;

  -- 7. private schema: no CREATE for PUBLIC, anon or authenticated
  select string_agg(coalesce(r.rolname, 'PUBLIC'), ', ') into problem
  from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'private' and a.privilege_type = 'CREATE'
    and (a.grantee = 0 or r.rolname in ('anon', 'authenticated'));
  if problem is not null then raise exception 'CREATE allowed on schema private for: %', problem; end if;

  -- 8. Every SECURITY DEFINER function, every public table and schema private belong to the trusted owner
  select string_agg(p.proname || ' owned by ' || p.proowner::regrole::text, ', ') into problem
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef and p.proowner::regrole::text <> 'postgres';
  if problem is not null then raise exception 'SECURITY DEFINER function with untrusted owner: %', problem; end if;

  select string_agg(c.relname || ' owned by ' || c.relowner::regrole::text, ', ') into problem
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relowner::regrole::text <> 'postgres';
  if problem is not null then raise exception 'Table with untrusted owner: %', problem; end if;

  select string_agg(n.nspname || ' owned by ' || n.nspowner::regrole::text, ', ') into problem
  from pg_namespace n where n.nspname = 'private' and n.nspowner::regrole::text <> 'postgres';
  if problem is not null then raise exception 'Schema private has untrusted owner: %', problem; end if;

  -- 9. No user trigger on a public table is disabled (the demo and consistency guards depend on them)
  select string_agg(c.relname || '.' || t.tgname, ', ') into problem
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal and t.tgenabled <> 'O';
  if problem is not null then raise exception 'Disabled triggers: %', problem; end if;
end $$;
