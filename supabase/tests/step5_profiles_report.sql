-- RESTO Step 5B-2A: privilege, RLS and structure check for public.profiles (migration 0004).
-- READ-ONLY: one SELECT, no writes. Reads the system catalogs only, never a profile.
-- Columns: section, check_name, actual_value, status. Every row must be PASS.
-- Columns, constraints, policies, triggers and function bodies are compared with their full expected text (only white
-- space is ignored). Change that text together with the migration that changes the object, never to get a PASS.
with
t as (select to_regclass('public.profiles') as oid),
acl as (  -- everything granted on profiles to anyone but its owner; attname is null for table-level privileges
  select null::name as attname, a.grantee, a.privilege_type from t join pg_class c on c.oid = t.oid
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where a.grantee <> c.relowner
  union all
  select att.attname, a.grantee, a.privilege_type from t join pg_class c on c.oid = t.oid join pg_attribute att on att.attrelid = c.oid
    cross join lateral aclexplode(att.attacl) a where att.attacl is not null and a.grantee <> c.relowner),
named as (select acl.attname, coalesce(r.rolname, 'PUBLIC') as grantee, acl.privilege_type from acl left join pg_roles r on r.oid = acl.grantee),
cols as (select privilege_type, string_agg(attname, ',' order by attname) as list from named
         where grantee = 'authenticated' and attname is not null group by privilege_type),
want_cols(privilege_type, list) as (values
  ('SELECT', 'bio,city_id,created_at,display_name,handle,hue,id,locale,updated_at'),
  ('INSERT', 'bio,city_id,display_name,handle,hue,locale'),
  ('UPDATE', 'bio,city_id,display_name,hue,locale')),
pol as (select p.polname::text as name,
          (case when p.polpermissive then 'permissive ' else 'restrictive ' end) || p.polcmd::text || ' '
          || (select string_agg(coalesce(r.rolname, 'PUBLIC'), ',') from unnest(p.polroles) o left join pg_roles r on r.oid = o)
          || ' using ' || coalesce(regexp_replace(pg_get_expr(p.polqual, p.polrelid), '\s+', ' ', 'g'), '-')
          || ' check ' || coalesce(regexp_replace(pg_get_expr(p.polwithcheck, p.polrelid), '\s+', ' ', 'g'), '-') as def
        from t join pg_policy p on p.polrelid = t.oid),
want_pol(name, def) as (values
  ('profiles_no_anonymous', $x$restrictive * authenticated using (NOT COALESCE(((( SELECT auth.jwt() AS jwt) ->> 'is_anonymous'::text))::boolean, false)) check (NOT COALESCE(((( SELECT auth.jwt() AS jwt) ->> 'is_anonymous'::text))::boolean, false))$x$),
  ('profiles_own_insert', $x$permissive a authenticated using - check (( SELECT auth.uid() AS uid) = auth_user_id)$x$),
  ('profiles_own_read', $x$permissive r authenticated using (( SELECT auth.uid() AS uid) = auth_user_id) check -$x$),
  ('profiles_own_update', $x$permissive w authenticated using (( SELECT auth.uid() AS uid) = auth_user_id) check (( SELECT auth.uid() AS uid) = auth_user_id)$x$)),
con as (select c.conname::text as name, replace(pg_get_constraintdef(c.oid), 'public.', '') || case when c.convalidated then '' else ' (not validated)' end as def
        from t join pg_constraint c on c.conrelid = t.oid where c.contype <> 'n'),
want_con(name, def) as (select name, regexp_replace(def, '\s+', ' ', 'g') from (values
  ('profiles_auth_user_id_key', $x$UNIQUE (auth_user_id)$x$),
  ('profiles_handle_key', $x$UNIQUE (handle)$x$),
  ('profiles_pkey', $x$PRIMARY KEY (id)$x$),
  ('profiles_auth_user_id_fkey', $x$FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE$x$),
  ('profiles_city_id_fkey', $x$FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL$x$),
  ('profiles_bio_valid', $x$CHECK ((((char_length(bio) >= 1) AND (char_length(bio) <= 300)) AND (bio !~ '[\u0001-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]'::text)))$x$),
  ('profiles_display_name_valid', $x$CHECK ((((char_length(display_name) >= 1) AND (char_length(display_name) <= 50)) AND (display_name ~ '[^\s\u00A0\u00AD\u115F\u1160\u2000-\u200F\u2028\u2029\u202F\u205F\u2800\u3000\u3164\uFE0E\uFE0F\uFEFF\uFFA0]'::text) AND (display_name !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]'::text)))$x$),
  ('profiles_handle_format', $x$CHECK ((((char_length(handle) >= 3) AND (char_length(handle) <= 30)) AND (handle ~ '^[a-z0-9]+([._][a-z0-9]+)*$'::text)))$x$),
  ('profiles_handle_not_reserved', $x$CHECK ((replace(replace(handle, '.'::text, ''::text), '_'::text, ''::text) <> ALL (ARRAY['resto'::text, 'restoapp'::text, 'restoee'::text, 'restoadmin'::text, 'restohelp'::text, 'restoofficial'::text,
    'restosupport'::text, 'restoteam'::text, 'admin'::text, 'administrator'::text, 'moderator'::text, 'mod'::text,
    'root'::text, 'system'::text, 'staff'::text, 'team'::text, 'official'::text, 'owner'::text,
    'security'::text, 'support'::text, 'help'::text, 'info'::text, 'contact'::text, 'abuse'::text,
    'postmaster'::text, 'webmaster'::text, 'noreply'::text, 'abi'::text, 'tugi'::text, 'api'::text,
    'auth'::text, 'login'::text, 'logout'::text, 'signin'::text, 'signup'::text, 'signout'::text,
    'register'::text, 'account'::text, 'settings'::text, 'konto'::text, 'seaded'::text, 'user'::text,
    'users'::text, 'profile'::text, 'profiles'::text, 'guest'::text, 'member'::text, 'anonymous'::text,
    'deleted'::text, 'everyone'::text, 'all'::text, 'kasutaja'::text, 'null'::text, 'undefined'::text,
    'demo'::text, 'test'::text, 'discover'::text, 'search'::text, 'feed'::text, 'rewards'::text,
    'restaurant'::text, 'restaurants'::text, 'restoran'::text, 'restoranid'::text, 'dish'::text, 'dishes'::text,
    'business'::text, 'about'::text, 'terms'::text, 'privacy'::text, 'legal'::text, 'billing'::text,
    'payments'::text])))$x$),
  ('profiles_hue_check', $x$CHECK (((hue >= 0) AND (hue <= 360)))$x$),
  ('profiles_locale_check', $x$CHECK ((locale = ANY (ARRAY['et'::text, 'en'::text])))$x$)) v(name, def)),
col as (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end
          || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), ''), '; ' order by a.attnum) as def
        from t join pg_attribute a on a.attrelid = t.oid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attnum > 0 and not a.attisdropped),
want_col(def) as (select regexp_replace($x$id uuid not null default gen_random_uuid();
    auth_user_id uuid not null default auth.uid();
    handle text not null;
    display_name text not null;
    bio text;
    city_id uuid;
    hue smallint not null default 30;
    locale text not null default 'et'::text;
    created_at timestamp with time zone not null default now();
    updated_at timestamp with time zone not null default now()$x$, '\s+', ' ', 'g')),
trg as (select g.tgname::text as name, g.tgenabled::text || ' ' || pg_get_triggerdef(g.oid) as def
        from t join pg_trigger g on g.tgrelid = t.oid where not g.tgisinternal),
want_trg(name, def) as (values
  ('profiles_forbid_identity_change', $x$O CREATE TRIGGER profiles_forbid_identity_change BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.forbid_profile_identity_change()$x$),
  ('profiles_normalize', $x$O CREATE TRIGGER profiles_normalize BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.normalize_profile()$x$),
  ('profiles_set_updated_at', $x$O CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.set_updated_at()$x$)),
fn as (select p.oid, p.proname::text as name,
         l.lanname || case when p.prosecdef then ' definer ' else ' invoker ' end || coalesce(array_to_string(p.proconfig, ','), '-') || ' '
         || regexp_replace(btrim(p.prosrc, E' \n\r\t'), '\s+', ' ', 'g') as def
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang where n.nspname = 'private'),
want_fn(name, def) as (values
  ('normalize_profile', $x$plpgsql invoker search_path="" begin new.handle := lower(btrim(new.handle) collate "C"); new.display_name := btrim(new.display_name); new.bio := nullif(btrim(new.bio), ''); return new; end$x$),
  ('forbid_profile_identity_change', $x$plpgsql invoker search_path="" begin if new.id is distinct from old.id or new.auth_user_id is distinct from old.auth_user_id then raise exception 'profiles.id and profiles.auth_user_id cannot be changed' using errcode = '23514'; end if; return new; end$x$),
  ('set_updated_at', $x$plpgsql invoker search_path="" begin new.updated_at := now(); return new; end$x$)),
-- Anything that could show profiles to someone else. The two trigger functions of 0004 are known and compared above.
own_schema as (select oid, nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema'),
reader_fn as (select n.nspname || '.' || p.proname as name from pg_proc p join own_schema n on n.oid = p.pronamespace
  where not (n.nspname = 'private' and p.proname in ('normalize_profile', 'forbid_profile_identity_change'))
    and (p.prosrc ~* '\mprofiles\M'
         or exists (select 1 from t join pg_class c on c.oid = t.oid where p.prorettype = c.reltype)
         or exists (select 1 from t join pg_depend d on d.refclassid = 'pg_class'::regclass and d.refobjid = t.oid
                    where d.classid = 'pg_proc'::regclass and d.objid = p.oid))),
checks(section, check_name, actual_value, ok, ord) as (
  select 'A', 'profiles exists, belongs to postgres, RLS on', coalesce((select c.relowner::regrole || ', rls=' || c.relrowsecurity from t join pg_class c on c.oid = t.oid), 'missing'),
         coalesce((select c.relowner::regrole::text = 'postgres' and c.relrowsecurity from t join pg_class c on c.oid = t.oid), false), 10
  union all select 'B', 'nobody but authenticated has any privilege', coalesce(string_agg(grantee || ':' || privilege_type || coalesce('(' || attname || ')', ''), ', '), 'none'), count(*) = 0, 20
    from named where grantee <> 'authenticated'
  union all select 'B', 'authenticated has no table-wide privilege', coalesce(string_agg(privilege_type, ', '), 'none'), count(*) = 0, 21
    from named where grantee = 'authenticated' and attname is null
  union all select 'B', 'columns authenticated may ' || w.privilege_type, coalesce(c.list, 'none'), c.list is not distinct from w.list, 22
    from want_cols w left join cols c using (privilege_type)
  union all select 'B', 'no other column privilege', coalesce(string_agg(privilege_type, ', '), 'none'), count(*) = 0, 23
    from cols where privilege_type not in (select privilege_type from want_cols)
  union all select 'C', 'policy ' || w.name, coalesce(p.def, 'missing'), p.def is not distinct from w.def, 30 from want_pol w left join pol p using (name)
  union all select 'C', 'no other policy', coalesce(string_agg(name, ', '), 'none'), count(*) = 0, 31 from pol where name not in (select name from want_pol)
  union all select 'D', 'columns, types and defaults', coalesce(c.def, 'missing'), c.def is not distinct from w.def, 40 from want_col w cross join col c
  union all select 'D', 'constraint ' || w.name, coalesce(c.def, 'missing'), c.def is not distinct from w.def, 41 from want_con w left join con c using (name)
  union all select 'D', 'no other constraint', coalesce(string_agg(name, ', '), 'none'), count(*) = 0, 42 from con where name not in (select name from want_con)
  union all select 'D', 'trigger ' || w.name, coalesce(g.def, 'missing'), g.def is not distinct from w.def, 43 from want_trg w left join trg g using (name)
  union all select 'D', 'no other trigger', coalesce(string_agg(name, ', '), 'none'), count(*) = 0, 44 from trg where name not in (select name from want_trg)
  union all select 'E', 'function private.' || w.name, coalesce(f.def, 'missing'), f.def is not distinct from w.def, 50 from want_fn w left join fn f using (name)
  union all select 'E', 'no RESTO trigger on auth.users', coalesce(string_agg(g.tgname, ', '), 'none'), count(*) = 0, 51
    from pg_trigger g join pg_proc p on p.oid = g.tgfoid join pg_namespace n on n.oid = p.pronamespace
    where g.tgrelid = to_regclass('auth.users') and not g.tgisinternal and n.nspname in ('public', 'private')
  union all select 'E', 'profiles is not published to Realtime', coalesce(string_agg(pubname, ', '), 'none'), count(*) = 0, 52
    from pg_publication_tables where schemaname = 'public' and tablename = 'profiles'
  union all select 'F', 'no view or materialized view reads profiles', coalesce(string_agg(distinct c.oid::regclass::text, ', '), 'none'), count(*) = 0, 60
    from t join pg_depend d on d.refclassid = 'pg_class'::regclass and d.refobjid = t.oid and d.classid = 'pg_rewrite'::regclass
    join pg_rewrite r on r.oid = d.objid join pg_class c on c.oid = r.ev_class
  union all select 'F', 'no other function mentions or returns profiles', coalesce(string_agg(name, ', '), 'none'), count(*) = 0, 61 from reader_fn
  union all select 'F', 'API roles can run only the two catalogue helpers',  -- also stops a function that hides the table name
         coalesce(string_agg(n.nspname || '.' || p.proname || ':' || r.role, ', '), 'none other'), count(*) = 0, 62
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace cross join (values ('anon'), ('authenticated')) r(role)
    where n.nspname in ('public', 'private') and has_function_privilege(r.role, p.oid, 'EXECUTE')
      and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)  -- PostgreSQL never lets anyone call these directly
      and not (n.nspname = 'private' and p.proname in ('restaurant_is_public', 'dish_is_public'))
  union all select 'F', 'no other table refers to profiles', coalesce(string_agg(c.conrelid::regclass || '.' || c.conname, ', '), 'none'), count(*) = 0, 63
    from t join pg_constraint c on c.confrelid = t.oid and c.contype = 'f'
  union all select 'F', 'API roles can write no other public table',
         coalesce(string_agg(c.relname || ':' || r.role, ', '), 'none'), count(*) = 0, 64
    from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(role)
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'profiles'
      and (has_any_column_privilege(r.role, c.oid, 'INSERT') or has_any_column_privilege(r.role, c.oid, 'UPDATE')
           or has_table_privilege(r.role, c.oid, 'DELETE') or has_table_privilege(r.role, c.oid, 'TRUNCATE'))
)
select section, check_name, actual_value, status from (
  select 'SUMMARY' as section, 'all checks' as check_name, count(*) filter (where ok) || ' of ' || count(*) || ' PASS' as actual_value,
         case when bool_and(ok) then 'PASS' else 'FAIL' end as status, 0 as ord from checks
  union all select section, check_name, actual_value, case when ok then 'PASS' else 'FAIL' end, ord from checks) r
order by ord, check_name;
