-- READ-ONLY verification report for the Step 3 demo data on the DEVELOPMENT project.
-- One single SELECT (one WITH statement): the SQL editor shows everything in ONE result set.
-- Columns: section, check_name, actual_value, status.
--   status PASS / FAIL : automatic checks (section A). Expected values are for the SEEDED state.
--   status REVIEW      : information for review by eye (section B). Never counted as PASS.
-- The first row (SUMMARY) is PASS only if all 22 automatic checks exist and every one is PASS.
-- Reads only. Changes nothing.

with
sc as (select '3c17a000-0000-4000-8000-000000000001'::uuid as city_id,
  array[
    '3c17a000-0000-4000-8000-000000000101',
    '3c17a000-0000-4000-8000-000000000102',
    '3c17a000-0000-4000-8000-000000000103',
    '3c17a000-0000-4000-8000-000000000104',
    '3c17a000-0000-4000-8000-000000000105',
    '3c17a000-0000-4000-8000-000000000106'
  ]::uuid[] as r_ids,
  array[
    '3c17a000-0000-4000-8000-000000000201',
    '3c17a000-0000-4000-8000-000000000202',
    '3c17a000-0000-4000-8000-000000000203',
    '3c17a000-0000-4000-8000-000000000204',
    '3c17a000-0000-4000-8000-000000000205',
    '3c17a000-0000-4000-8000-000000000206',
    '3c17a000-0000-4000-8000-000000000207',
    '3c17a000-0000-4000-8000-000000000208',
    '3c17a000-0000-4000-8000-000000000209',
    '3c17a000-0000-4000-8000-000000000210',
    '3c17a000-0000-4000-8000-000000000211',
    '3c17a000-0000-4000-8000-000000000212',
    '3c17a000-0000-4000-8000-000000000213',
    '3c17a000-0000-4000-8000-000000000214',
    '3c17a000-0000-4000-8000-000000000215',
    '3c17a000-0000-4000-8000-000000000216',
    '3c17a000-0000-4000-8000-000000000217',
    '3c17a000-0000-4000-8000-000000000218',
    '3c17a000-0000-4000-8000-000000000219',
    '3c17a000-0000-4000-8000-000000000220',
    '3c17a000-0000-4000-8000-000000000221',
    '3c17a000-0000-4000-8000-000000000222',
    '3c17a000-0000-4000-8000-000000000223',
    '3c17a000-0000-4000-8000-000000000224'
  ]::uuid[] as d_ids),
env as (select count(*) as n, min(name) as name from public.app_environment),
-- the Step 3 restaurants, matched on identity (id + slug + legacy_key + city + demo)
rs as (select r.* from public.restaurants r, sc where r.id = any (sc.r_ids)),
ds as (select d.* from public.dishes d, sc where d.id = any (sc.d_ids)),
checks as (
  select 'A'::text as section, 'environment marker: exactly one row, name = development'::text as check_name,
         'rows=' || env.n || ' name=' || coalesce(env.name, '(none)') as actual_value,
         case when env.n = 1 and env.name = 'development' then 'PASS' else 'FAIL' end as status, 1 as ord from env
  union all select 'A', 'Step 3 city present (id, slug parnu-demo, is_demo, EE)',
         count(*)::text, case when count(*) = 1 then 'PASS' else 'FAIL' end, 2
         from public.cities c, sc where c.id = sc.city_id and c.slug = 'parnu-demo' and c.is_demo and c.country_code = 'EE'
  union all select 'A', 'Step 3 restaurants present with full identity (expected 6)',
         count(*)::text, case when count(*) = 6 then 'PASS' else 'FAIL' end, 3
         from rs, sc where rs.is_demo and rs.city_id = sc.city_id and rs.slug like 'demo-%' and rs.legacy_key = 'step3:' || rs.slug
  union all select 'A', 'restaurants published, not archived, with address and coordinates (expected 6)',
         count(*)::text, case when count(*) = 6 then 'PASS' else 'FAIL' end, 4
         from rs where status = 'published' and archived_at is null and address_line is not null and lat is not null and lng is not null
  union all select 'A', 'opening-hours rows for Step 3 restaurants (expected 42)',
         count(*)::text, case when count(*) = 42 then 'PASS' else 'FAIL' end, 5
         from public.restaurant_hours h, sc where h.restaurant_id = any (sc.r_ids)
  union all select 'A', 'restaurants with all 7 weekdays (expected 6)',
         count(*)::text, case when count(*) = 6 then 'PASS' else 'FAIL' end, 6
         from (select h.restaurant_id from public.restaurant_hours h, sc where h.restaurant_id = any (sc.r_ids)
               group by h.restaurant_id having count(distinct h.weekday) = 7) q
  union all select 'A', 'Step 3 dishes present with full identity (expected 24)',
         count(*)::text, case when count(*) = 24 then 'PASS' else 'FAIL' end, 7
         from ds where ds.is_demo and ds.legacy_key = 'step3:' || ds.slug and ds.slug like 'demo-%'
  union all select 'A', 'dishes per restaurant (expected 4 each)',
         coalesce(min(n)::text || '..' || max(n)::text, 'none'), case when count(*) = 6 and min(n) = 4 and max(n) = 4 then 'PASS' else 'FAIL' end, 8
         from (select restaurant_id, count(*) as n from ds group by restaurant_id) q
  union all select 'A', 'distinct dish categories used (expected 5)',
         count(distinct menu_category)::text, case when count(distinct menu_category) = 5 then 'PASS' else 'FAIL' end, 9 from ds
  union all select 'A', 'unavailable dishes (expected 1)',
         count(*)::text, case when count(*) = 1 then 'PASS' else 'FAIL' end, 10 from ds where not is_available
  union all select 'A', 'media rows under Step 3 restaurants (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 11
         from public.restaurant_media m, sc where m.restaurant_id = any (sc.r_ids)
  union all select 'A', 'foreign restaurants in the Step 3 city (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 12
         from public.restaurants r, sc where r.city_id = sc.city_id and r.id <> all (sc.r_ids)
  union all select 'A', 'foreign dishes under Step 3 restaurants (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 13
         from public.dishes d, sc where d.restaurant_id = any (sc.r_ids) and d.id <> all (sc.d_ids)
  union all select 'A', 'foreign rows holding a step3: legacy_key (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 14
         from (select r.id from public.restaurants r, sc where r.legacy_key like 'step3:%' and r.id <> all (sc.r_ids)
               union all select d.id from public.dishes d, sc where d.legacy_key like 'step3:%' and d.id <> all (sc.d_ids)) q
  union all select 'A', 'is_demo parent/child mismatches in the whole database (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 15
         from (select r.id from public.restaurants r join public.cities c on c.id = r.city_id where r.is_demo <> c.is_demo
               union all select d.id from public.dishes d join public.restaurants r on r.id = d.restaurant_id where d.is_demo <> r.is_demo
               union all select m.id from public.restaurant_media m join public.restaurants r on r.id = m.restaurant_id where m.is_demo <> r.is_demo) q
  union all select 'A', 'demo values only in *_seed columns: real rating/count/follower columns untouched (expected 0 violations)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 16
         from (select id from rs where rating_avg is not null or review_count <> 0 or follower_count <> 0
                 or rating_seed is null or review_count_seed is null or follower_count_seed is null
               union all select id from ds where rating_avg is not null or review_count <> 0 or rating_seed is null or review_count_seed is null) q
  union all select 'A', 'seed columns set on non-demo rows anywhere (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 17
         from (select id from public.restaurants where not is_demo and (rating_seed is not null or review_count_seed is not null or follower_count_seed is not null)
               union all select id from public.dishes where not is_demo and (rating_seed is not null or review_count_seed is not null)) q
  union all select 'A', 'synthetic coordinates within 0.02 degrees of the city centre (expected 0 outside)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 18
         from rs, public.cities c, sc where c.id = sc.city_id and (abs(rs.lat - c.lat) > 0.02 or abs(rs.lng - c.lng) > 0.02)
  union all select 'A', 'no contact data or website on Step 3 restaurants (expected 0)',
         count(*)::text, case when count(*) = 0 then 'PASS' else 'FAIL' end, 19
         from rs where contact_email is not null or contact_phone is not null or website_url is not null
  union all select 'A', 'demo markers: tag demo, fictional note and synthetic-address text (expected 6 and 24)',
         (select count(*) from rs where 'demo' = any (tags) and description like '%Fictional demo venue.%' and address_line like '%(fictional address)')::text
           || ' restaurants, ' || (select count(*) from ds where 'demo' = any (tags))::text || ' dishes',
         case when (select count(*) from rs where 'demo' = any (tags) and description like '%Fictional demo venue.%' and address_line like '%(fictional address)') = 6
               and (select count(*) from ds where 'demo' = any (tags)) = 24 then 'PASS' else 'FAIL' end, 20
  union all select 'A', 'cuisines used by Step 3 restaurants (expected 6 distinct)',
         count(distinct cuisine_id)::text, case when count(distinct cuisine_id) = 6 and bool_and(cuisine_id is not null) then 'PASS' else 'FAIL' end, 21 from rs
  union all select 'A', 'publicly visible by the policy rules: restaurants (expected 6) and dishes (expected 24)',
         (select count(*) from rs where status = 'published' and archived_at is null)::text || ' / ' ||
         (select count(*) from ds join rs on rs.id = ds.restaurant_id where ds.archived_at is null and rs.status = 'published' and rs.archived_at is null)::text,
         case when (select count(*) from rs where status = 'published' and archived_at is null) = 6
               and (select count(*) from ds join rs on rs.id = ds.restaurant_id where ds.archived_at is null and rs.status = 'published' and rs.archived_at is null) = 24
              then 'PASS' else 'FAIL' end, 22
)
select section, check_name, actual_value, status
from (
  select 'SUMMARY'::text as section, 'all automatic checks (section A)'::text as check_name,
         count(*) filter (where status = 'PASS') || ' of ' || count(*) || ' PASS (expected 22 of 22)' as actual_value,
         case when count(*) = 22 and bool_and(status = 'PASS') then 'PASS' else 'FAIL' end as status, 0 as ord
  from checks
  union all select section, check_name, actual_value, status, ord from checks
  -- B: information, review by eye (never PASS)
  union all select 'B', 'demo rows in the database that are NOT Step 3 records (cities / restaurants / dishes / media)',
         (select count(*) from public.cities c, sc where c.is_demo and c.id <> sc.city_id)::text || ' / '
         || (select count(*) from public.restaurants r, sc where r.is_demo and r.id <> all (sc.r_ids))::text || ' / '
         || (select count(*) from public.dishes d, sc where d.is_demo and d.id <> all (sc.d_ids))::text || ' / '
         || (select count(*) from public.restaurant_media m, sc where m.is_demo and m.restaurant_id <> all (sc.r_ids))::text, 'REVIEW', 101
  union all select 'B', 'non-demo rows in the database (cities / restaurants / dishes / media)',
         (select count(*) from public.cities where not is_demo)::text || ' / ' || (select count(*) from public.restaurants where not is_demo)::text
         || ' / ' || (select count(*) from public.dishes where not is_demo)::text || ' / ' || (select count(*) from public.restaurant_media where not is_demo)::text, 'REVIEW', 102
  union all select 'B', 'restaurant ' || rs.slug,
         rs.name || '; price ' || rs.price_level || '; ' || rs.status || '; seed rating ' || rs.rating_seed || ' (' || rs.review_count_seed || ' reviews, '
         || rs.follower_count_seed || ' followers); ' || rs.address_line || '; ' || rs.lat || ',' || rs.lng, 'REVIEW', 110 from rs
  union all select 'B', 'this session',
         'current_user=' || current_user || ' session_user=' || session_user || ' db=' || current_database(), 'REVIEW', 120
) report
order by ord, check_name;
