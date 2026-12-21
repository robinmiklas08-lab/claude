-- READ-ONLY combined verification report for the development project after applying 0001-0003.
-- One single SELECT (one WITH statement), so the SQL editor shows everything in ONE result set.
-- Columns: section, check_name, actual_value, status
--   status PASS / FAIL : automatic checks (sections A, A2, A3). Every one must be PASS.
--   status REVIEW      : information for manual review by eye (sections B, B2). Never counted as PASS.
-- The first row (SUMMARY) is PASS only when all 18 automatic checks exist and every one is PASS.
-- The checks are the same as in step2_verify.sql; that file is unchanged.

with
-- ===== A =====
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
        where r.rolname = 'authenticator' and c like 'pgrst.db_schemas=%'),
-- ===== A2 =====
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
owner_role as (select r.rolname, r.rolsuper, r.rolbypassrls from pg_roles r where r.rolname = 'postgres'),
-- ===== A3 =====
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
sess as (select current_setting('session_replication_role') as v),
-- ===== the 18 automatic checks: section, check_name, actual_value, status, ord =====
checks as (
  select 'A'::text as section, 'tables without RLS'::text as check_name,
         coalesce(string_agg(relname, ', '), '(none)') as actual_value,
         case when count(*) = 0 then 'PASS' else 'FAIL' end as status, 101 as ord from rls
  union all select 'A', 'anon/authenticated/PUBLIC table privileges other than SELECT',
         coalesce(string_agg(relname||':'||privilege_type||':'||grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 102 from tbl_acl
  union all select 'A', 'anon/authenticated/PUBLIC column privileges other than SELECT',
         coalesce(string_agg(relname||'.'||attname, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 103 from col_acl
  union all select 'A', 'app_environment accessible to any role other than its owner (PUBLIC, anon, authenticated, service_role, ...)',
         coalesce(string_agg(privilege_type||':'||grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 104 from env_acl
  union all select 'A', 'functions in public',
         coalesce(string_agg(proname, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 105 from pub_fn
  union all select 'A', 'unexpected EXECUTE on private functions',
         coalesce(string_agg(proname||':'||grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 106 from priv_exec
  union all select 'A', 'SECURITY DEFINER without search_path=""',
         coalesce(string_agg(proname, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 107 from secdef
  union all select 'A', 'CREATE on private for PUBLIC/anon/authenticated',
         coalesce(string_agg(grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 108 from priv_create
  union all select 'A', 'private not listed in authenticator pgrst.db_schemas (empty = not visible to SQL, check dashboard)',
         coalesce(string_agg(c, ' '), 'no setting visible'),
         case when count(*) filter (where c ~ '(^|[=, ])private([, ]|$)') = 0 then 'PASS' else 'FAIL' end, 109 from exposed
  union all select 'A2', 'SECURITY DEFINER functions not owned by postgres',
         coalesce(string_agg(proname||':'||owner, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 201 from fn_owner
  union all select 'A2', 'public tables not owned by postgres',
         coalesce(string_agg(relname||':'||owner, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 202 from tbl_owner
  union all select 'A2', 'schema private not owned by postgres',
         coalesce(string_agg(nspname||':'||owner, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 203 from sch_owner
  union all select 'A2', 'anon/authenticated/authenticator/service_role are not members of postgres',
         coalesce(string_agg(rolname, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 204 from members
  union all select 'A2', 'private functions grantable (WITH GRANT OPTION) by non-owner',
         coalesce(string_agg(proname||':'||grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 205 from grant_opt
  union all select 'A2', 'CREATE on schema public for PUBLIC/anon/authenticated',
         coalesce(string_agg(grantee, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 206 from pub_create
  union all select 'A2', 'owner role postgres exists (info: superuser / bypassrls shown)',
         coalesce(string_agg('superuser='||rolsuper||' bypassrls='||rolbypassrls, ', '), 'missing'),
         case when count(*) = 1 then 'PASS' else 'FAIL' end, 207 from owner_role
  union all select 'A3', 'expected guard triggers missing or disabled',
         coalesce(string_agg(tbl||'.'||trg, ', '), '(none)'),
         case when count(*) = 0 then 'PASS' else 'FAIL' end, 301 from missing
  union all select 'A3', 'session_replication_role is origin (info for this session)',
         coalesce(string_agg(v, ', '), '(no value)'),
         case when count(*) = 1 and bool_and(v = 'origin') then 'PASS' else 'FAIL' end, 302 from sess
)
select section, check_name, actual_value, status
from (
  -- summary: PASS only if exactly the 18 automatic checks exist and all are PASS
  select 'SUMMARY'::text as section, 'all automatic checks (A, A2, A3)'::text as check_name,
         count(*) filter (where status = 'PASS') || ' of ' || count(*) || ' PASS (expected 18 of 18)' as actual_value,
         case when count(*) = 18 and bool_and(status = 'PASS') then 'PASS' else 'FAIL' end as status,
         0 as ord
  from checks
  union all select section, check_name, actual_value, status, ord from checks
  -- ===== B: information, review by eye (never PASS) =====
  union all select 'B', 'app_environment name',
         coalesce((select string_agg(name::text, ', ') from public.app_environment), '(no row)'), 'REVIEW', 401
  union all select 'B', 'demo rows',
         'cities=' || (select count(*) from public.cities where is_demo)
         || ' restaurants=' || (select count(*) from public.restaurants where is_demo)
         || ' dishes=' || (select count(*) from public.dishes where is_demo)
         || ' media=' || (select count(*) from public.restaurant_media where is_demo), 'REVIEW', 402
  union all select 'B', 'function ' || n.nspname || '.' || p.proname,
         'owner=' || p.proowner::regrole::text || '; security_definer=' || p.prosecdef
         || '; config=' || coalesce(p.proconfig::text, '(none)') || '; acl=' || coalesce(p.proacl::text, '(default)'),
         'REVIEW', 403
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private')
  union all select 'B', 'table public.' || c.relname,
         'owner=' || c.relowner::regrole::text || '; rls_on=' || c.relrowsecurity || '; rls_forced=' || c.relforcerowsecurity,
         'REVIEW', 404
         from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'
  union all select 'B', 'policy ' || schemaname || '.' || tablename || '.' || policyname,
         'cmd=' || cmd || '; roles=' || roles::text || '; qual=' || coalesce(qual, '(none)'), 'REVIEW', 405
         from pg_policies where schemaname = 'public'
  -- ===== B2: who could change these objects? only roles you trust should appear =====
  union all select 'B2', 'roles that are members of postgres (can alter owner-only objects)',
         coalesce((select string_agg(m.rolname, ', ' order by m.rolname)
                   from pg_auth_members am join pg_roles o on o.oid = am.roleid and o.rolname = 'postgres'
                   join pg_roles m on m.oid = am.member), '(none)'), 'REVIEW', 501
  union all select 'B2', 'superuser or bypassrls roles',
         coalesce((select string_agg(rolname || case when rolsuper then ' [superuser]' else '' end
                                     || case when rolbypassrls then ' [bypassrls]' else '' end, ', ' order by rolname)
                   from pg_roles where rolsuper or rolbypassrls), '(none)'), 'REVIEW', 502
  union all select 'B2', 'this session',
         'current_user=' || current_user || ' session_user=' || session_user
         || ' is_superuser=' || current_setting('is_superuser') || ' db=' || current_database(), 'REVIEW', 503
) report
order by ord, check_name;
