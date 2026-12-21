-- READ-ONLY verification for the development project after applying 0001-0003.
-- Contains only SELECT statements. Safe to paste into the SQL editor.

-- A. Findings that must all be PASS
with
rls as (select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity),
tbl_acl as (select c.relname, a.privilege_type, coalesce(r.rolname, 'PUBLIC') as grantee
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
        left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' and c.relkind in ('r','p')
          and (a.grantee = 0 or r.rolname in ('anon','authenticated')) and a.privilege_type <> 'SELECT'),
col_acl as (select c.relname, att.attname, a.privilege_type
        from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(att.attacl) a left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' and att.attacl is not null
          and (a.grantee = 0 or r.rolname in ('anon','authenticated')) and a.privilege_type <> 'SELECT'),
env_acl as (select a.privilege_type, coalesce(r.rolname, 'PUBLIC') as grantee from pg_class c join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' and c.relname = 'app_environment' and a.grantee <> c.relowner
      union all
      select a.privilege_type || '(column ' || att.attname || ')', coalesce(r.rolname, 'PUBLIC')
        from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
        cross join lateral aclexplode(att.attacl) a left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' and c.relname = 'app_environment' and att.attacl is not null and a.grantee <> c.relowner),
pub_fn as (select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prokind = 'f'),
priv_exec as (select p.proname, coalesce(r.rolname, 'PUBLIC') as grantee
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'private' and a.privilege_type = 'EXECUTE'
          and (a.grantee = 0 or r.rolname in ('anon','authenticated'))
          and p.proname not in ('restaurant_is_public','dish_is_public')),
secdef as (select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public','private') and p.prosecdef
          and not coalesce(p.proconfig @> array['search_path=""'], false)),
priv_create as (select coalesce(r.rolname, 'PUBLIC') as grantee from pg_namespace n
        cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
        left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'private' and a.privilege_type = 'CREATE'
          and (a.grantee = 0 or r.rolname in ('anon','authenticated'))),
exposed as (select r.rolname, c from pg_roles r, unnest(coalesce(r.rolconfig, '{}')) c
        where r.rolname = 'authenticator' and c like 'pgrst.db_schemas=%')
select 'tables without RLS' as check, case when count(*) = 0 then 'PASS' else 'FAIL' end as result, coalesce(string_agg(relname, ', '), '') as detail from rls
union all select 'anon/authenticated/PUBLIC table privileges other than SELECT', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(relname||':'||privilege_type||':'||grantee, ', '), '') from tbl_acl
union all select 'anon/authenticated/PUBLIC column privileges other than SELECT', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(relname||'.'||attname, ', '), '') from col_acl
union all select 'app_environment accessible to any role other than its owner (PUBLIC, anon, authenticated, service_role, ...)', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(privilege_type||':'||grantee, ', '), '') from env_acl
union all select 'functions in public', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(proname, ', '), '') from pub_fn
union all select 'unexpected EXECUTE on private functions', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(proname||':'||grantee, ', '), '') from priv_exec
union all select 'SECURITY DEFINER without search_path=""', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(proname, ', '), '') from secdef
union all select 'CREATE on private for PUBLIC/anon/authenticated', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(grantee, ', '), '') from priv_create
union all select 'private not listed in authenticator pgrst.db_schemas (empty = not visible to SQL, check dashboard)', case when count(*) filter (where c ~ '(^|[=, ])private([, ]|$)') = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(c, ' '), 'no setting visible') from exposed;

-- A2. Ownership and who can alter the objects (all must be PASS)
with
fn_owner as (select p.proname, p.proowner::regrole::text as owner from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public','private') and p.prosecdef and p.proowner::regrole::text <> 'postgres'),
tbl_owner as (select c.relname, c.relowner::regrole::text as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r','p') and c.relowner::regrole::text <> 'postgres'),
sch_owner as (select n.nspname, n.nspowner::regrole::text as owner from pg_namespace n
        where n.nspname = 'private' and n.nspowner::regrole::text <> 'postgres'),
members as (select r.rolname from pg_roles r where r.rolname in ('anon','authenticated','authenticator','service_role')
        and pg_has_role(r.oid, 'postgres', 'MEMBER')),
grant_opt as (select p.proname, coalesce(g.rolname,'PUBLIC') as grantee from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles g on g.oid = a.grantee
        where n.nspname = 'private' and a.is_grantable and a.grantee <> p.proowner),
pub_create as (select coalesce(g.rolname,'PUBLIC') as grantee from pg_namespace n
        cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a left join pg_roles g on g.oid = a.grantee
        where n.nspname = 'public' and a.privilege_type = 'CREATE' and (a.grantee = 0 or g.rolname in ('anon','authenticated'))),
owner_role as (select r.rolname, r.rolsuper, r.rolbypassrls from pg_roles r where r.rolname = 'postgres')
select 'SECURITY DEFINER functions not owned by postgres' as check, case when count(*) = 0 then 'PASS' else 'FAIL' end as result, coalesce(string_agg(proname||':'||owner, ', '), '') as detail from fn_owner
union all select 'public tables not owned by postgres', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(relname||':'||owner, ', '), '') from tbl_owner
union all select 'schema private not owned by postgres', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(nspname||':'||owner, ', '), '') from sch_owner
union all select 'anon/authenticated/authenticator/service_role are not members of postgres', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(rolname, ', '), '') from members
union all select 'private functions grantable (WITH GRANT OPTION) by non-owner', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(proname||':'||grantee, ', '), '') from grant_opt
union all select 'CREATE on schema public for PUBLIC/anon/authenticated', case when count(*) = 0 then 'PASS' else 'FAIL' end, coalesce(string_agg(grantee, ', '), '') from pub_create
union all select 'owner role postgres exists (info: superuser / bypassrls shown)', case when count(*) = 1 then 'PASS' else 'FAIL' end, coalesce(string_agg('superuser='||rolsuper||' bypassrls='||rolbypassrls, ', '), 'missing') from owner_role;

-- A3. Guard triggers present and enabled (all must be PASS)
with
expected(tbl, trg) as (values
  ('cities','cities_set_updated_at'),('cities','cities_validate_timezone'),('cities','cities_assert_demo'),('cities','cities_forbid_demo_flip'),
  ('restaurants','restaurants_set_updated_at'),('restaurants','restaurants_validate_timezone'),('restaurants','restaurants_assert_demo'),
  ('restaurants','restaurants_forbid_demo_flip'),('restaurants','restaurants_city_demo'),
  ('dishes','dishes_set_updated_at'),('dishes','dishes_assert_demo'),('dishes','dishes_forbid_demo_flip'),
  ('dishes','dishes_forbid_restaurant_change'),('dishes','dishes_demo_consistency'),
  ('restaurant_media','restaurant_media_set_updated_at'),('restaurant_media','restaurant_media_assert_demo'),
  ('restaurant_media','restaurant_media_forbid_demo_flip'),('restaurant_media','restaurant_media_forbid_restaurant_change'),
  ('restaurant_media','restaurant_media_demo_consistency')),
missing as (select e.tbl, e.trg from expected e
  where not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname = e.tbl and t.tgname = e.trg and t.tgenabled = 'O')),
sess as (select current_setting('session_replication_role') as v)
select 'expected guard triggers missing or disabled' as check, case when count(*) = 0 then 'PASS' else 'FAIL' end as result, coalesce(string_agg(tbl||'.'||trg, ', '), '') as detail from missing
union all select 'session_replication_role is origin (info for this session)', case when v = 'origin' then 'PASS' else 'FAIL' end, v from sess;

-- B. Information (review by eye)
select 'app_environment' as item, name as value from public.app_environment;
select 'demo rows' as item, (select count(*) from public.cities where is_demo) as cities,
       (select count(*) from public.restaurants where is_demo) as restaurants,
       (select count(*) from public.dishes where is_demo) as dishes,
       (select count(*) from public.restaurant_media where is_demo) as media;
select n.nspname as schema, p.proname as function, p.proowner::regrole as owner, p.prosecdef as security_definer,
       p.proconfig as config, p.proacl as acl
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public','private') order by 1, 2;
select c.relname as table, c.relowner::regrole as owner, c.relrowsecurity as rls_on, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;
select schemaname, tablename, policyname, cmd, roles, qual from pg_policies where schemaname = 'public' order by tablename, policyname;

-- B2. Who could change these objects? Review by eye: only roles you trust should appear.
select 'roles that are members of postgres (can alter owner-only objects)' as item, coalesce(string_agg(m.rolname, ', ' order by m.rolname), '(none)') as roles
from pg_auth_members am join pg_roles o on o.oid = am.roleid and o.rolname = 'postgres' join pg_roles m on m.oid = am.member;
select 'superuser or bypassrls roles' as item, string_agg(rolname || case when rolsuper then ' [superuser]' else '' end || case when rolbypassrls then ' [bypassrls]' else '' end, ', ' order by rolname) as roles
from pg_roles where rolsuper or rolbypassrls;
select 'this session' as item, current_user as current_user, session_user as session_user, current_setting('is_superuser') as is_superuser, current_database() as db;
