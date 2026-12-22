-- RESTO Step 4B: anon/authenticated privilege check for the catalogue reads the app performs.
-- READ-ONLY: one SELECT (one WITH statement), no writes, no function calls with side effects.
-- Run on RESTO DEVELOPMENT only, after the Step 2 migrations. It changes nothing and needs no credentials in this file.
-- Columns: section, check_name, actual_value, status
--   status PASS / FAIL : automatic checks (sections A-F). Every one must be PASS.
--   status REVIEW      : information for manual review by eye (section G). Never counted as PASS.
-- The first row (SUMMARY) is PASS only when every automatic check passes.
-- Keep the A list in step with lib/data/supabase-columns.ts (tests/unit/schema-contract.spec.ts enforces this).
with
roles(r) as (values ('anon'), ('authenticated')),
need(tbl, col) as (values
  ('cities','id'),('cities','slug'),('cities','name'),('cities','country_code'),('cities','lat'),('cities','lng'),
  ('cities','bounds_north'),('cities','bounds_south'),('cities','bounds_east'),('cities','bounds_west'),
  ('cities','timezone'),('cities','is_demo'),
  ('cuisines','id'),('cuisines','name'),
  ('restaurants','id'),('restaurants','slug'),('restaurants','name'),('restaurants','tagline'),('restaurants','description'),
  ('restaurants','cuisine_id'),('restaurants','city_id'),('restaurants','address_line'),('restaurants','postal_code'),
  ('restaurants','lat'),('restaurants','lng'),('restaurants','timezone'),('restaurants','price_level'),('restaurants','currency'),
  ('restaurants','tags'),('restaurants','rating_avg'),('restaurants','review_count'),('restaurants','follower_count'),('restaurants','is_demo'),
  ('restaurant_hours','restaurant_id'),('restaurant_hours','weekday'),('restaurant_hours','opens'),('restaurant_hours','closes'),('restaurant_hours','is_closed'),
  ('dishes','id'),('dishes','restaurant_id'),('dishes','slug'),('dishes','name'),('dishes','description'),('dishes','menu_category'),
  ('dishes','price'),('dishes','currency'),('dishes','tags'),('dishes','is_available'),('dishes','position'),
  ('dishes','rating_avg'),('dishes','review_count'),('dishes','is_demo')),
forbidden(tbl, col) as (values
  ('restaurants','archived_at'),('restaurants','suspended_at'),('restaurants','published_by'),('dishes','archived_at')),
writes(tbl) as (values ('cities'),('cuisines'),('restaurants'),('restaurant_hours'),('dishes'),('restaurant_media'),('app_environment')),
rls(tbl) as (values ('cities'),('cuisines'),('restaurants'),('restaurant_hours'),('dishes'),('restaurant_media')),
checks as (
  -- A: every column the app selects is readable
  select 'A'::text as section,
         ('all needed columns of public.' || n.tbl || ' readable as ' || ro.r)::text as check_name,
         (case when count(*) filter (where not (x.ex and x.priv)) = 0 then 'all ' || count(*) || ' readable'
               else 'NOT readable or missing: ' || string_agg(n.col, ', ' order by n.col) filter (where not (x.ex and x.priv)) end)::text as actual_value,
         (case when count(*) filter (where not (x.ex and x.priv)) = 0 then 'PASS' else 'FAIL' end)::text as status,
         10 as ord
  from need n
  cross join roles ro
  cross join lateral (
    select e.ex, case when e.ex then has_column_privilege(ro.r, 'public.' || n.tbl, n.col, 'SELECT') else false end as priv
    from (select exists (select 1 from pg_attribute a
                         where a.attrelid = to_regclass('public.' || n.tbl) and a.attname = n.col
                           and a.attnum > 0 and not a.attisdropped) as ex) e) x
  group by n.tbl, ro.r
  union all
  -- B: columns that must stay unreadable
  select 'B', 'no SELECT on public.' || f.tbl || '.' || f.col || ' as ' || ro.r,
         case when x.ex then x.priv::text else 'column does not exist' end,
         case when x.ex and not x.priv then 'PASS' else 'FAIL' end, 20
  from forbidden f
  cross join roles ro
  cross join lateral (
    select e.ex, case when e.ex then has_column_privilege(ro.r, 'public.' || f.tbl, f.col, 'SELECT') else false end as priv
    from (select exists (select 1 from pg_attribute a
                         where a.attrelid = to_regclass('public.' || f.tbl) and a.attname = f.col
                           and a.attnum > 0 and not a.attisdropped) as ex) e) x
  union all
  -- C: no write privileges at all
  select 'C', 'no write privileges on public.' || w.tbl || ' for ' || ro.r,
         coalesce(string_agg(op.op, ',' order by op.op) filter (where p.granted), 'none'),
         case when bool_or(p.granted) then 'FAIL' else 'PASS' end, 30
  from writes w
  cross join roles ro
  cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) op(op)
  cross join lateral (
    select case when op.op in ('DELETE', 'TRUNCATE') then has_table_privilege(ro.r, 'public.' || w.tbl, op.op)
                else has_any_column_privilege(ro.r, 'public.' || w.tbl, op.op) end as granted) p
  group by w.tbl, ro.r
  union all
  select 'C', 'no SELECT on public.app_environment as ' || ro.r,
         has_any_column_privilege(ro.r, 'public.app_environment', 'SELECT')::text,
         case when has_any_column_privilege(ro.r, 'public.app_environment', 'SELECT') then 'FAIL' else 'PASS' end, 31
  from roles ro
  union all
  -- D: row level security enabled
  select 'D', 'row level security enabled on public.' || r.tbl, coalesce(c.relrowsecurity::text, 'table missing'),
         case when coalesce(c.relrowsecurity, false) then 'PASS' else 'FAIL' end, 40
  from rls r left join pg_class c on c.oid = to_regclass('public.' || r.tbl)
  union all
  -- E: the five public-read policies exist, are SELECT-only, and no other policy exists
  select 'E', 'policy ' || p.pol || ' on ' || p.tbl,
         coalesce(pp.cmd || ' to ' || array_to_string(pp.roles, ','), 'missing'),
         case when pp.cmd = 'SELECT' and 'anon' = any (pp.roles) and 'authenticated' = any (pp.roles) then 'PASS' else 'FAIL' end, 50
  from (values ('cities','cities_public_read'), ('cuisines','cuisines_public_read'), ('restaurants','restaurants_public_read'),
               ('restaurant_hours','restaurant_hours_public_read'), ('dishes','dishes_public_read')) p(tbl, pol)
  left join pg_policies pp on pp.schemaname = 'public' and pp.tablename = p.tbl and pp.policyname = p.pol
  union all
  select 'E', 'no non-SELECT policies on the catalogue tables',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 51
  from pg_policies
  where schemaname = 'public' and cmd <> 'SELECT'
    and tablename in ('cities','cuisines','restaurants','restaurant_hours','dishes','restaurant_media')
  union all
  -- F: the policy helper functions are the only private functions anon can run
  select 'F', 'USAGE on schema private as anon', has_schema_privilege('anon', 'private', 'USAGE')::text,
         case when has_schema_privilege('anon', 'private', 'USAGE') then 'PASS' else 'FAIL' end, 60
  union all
  select 'F', 'private functions executable by anon', coalesce(string_agg(p.proname, ',' order by p.proname), 'none'),
         case when coalesce(string_agg(p.proname, ',' order by p.proname), '') = 'dish_is_public,restaurant_is_public' then 'PASS' else 'FAIL' end, 61
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE')
  union all
  -- G: information for review by eye (never PASS)
  select 'G', 'policy ' || tablename || '.' || policyname, cmd || ' | ' || coalesce(qual, '(none)'), 'REVIEW', 70
  from pg_policies
  where schemaname = 'public' and tablename in ('cities','cuisines','restaurants','restaurant_hours','dishes','restaurant_media')
  union all
  select 'G', 'demo seed columns anon can read (granted by design; the app never selects them)',
         coalesce(string_agg(t.tbl || '.' || t.col, ', ' order by t.tbl, t.col), 'none'), 'REVIEW', 71
  from (values ('restaurants','rating_seed'), ('restaurants','review_count_seed'), ('restaurants','follower_count_seed'),
               ('dishes','rating_seed'), ('dishes','review_count_seed')) t(tbl, col)
  where has_column_privilege('anon', 'public.' || t.tbl, t.col, 'SELECT')
  union all
  select 'G', 'this session', 'current_user=' || current_user || ' db=' || current_database(), 'REVIEW', 72
)
select section, check_name, actual_value, status
from (
  select 'SUMMARY'::text as section, 'all automatic checks (A-F)'::text as check_name,
         (count(*) filter (where status = 'PASS') || ' of ' || count(*) || ' PASS')::text as actual_value,
         (case when count(*) filter (where status = 'PASS') = count(*) and count(*) > 0 then 'PASS' else 'FAIL' end)::text as status,
         0 as ord
  from checks where status in ('PASS', 'FAIL')
  union all
  select section, check_name, actual_value, status, ord from checks
) report
order by ord, check_name;
