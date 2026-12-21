-- Step 3 tests: demo seed, verify report and removal. LOCAL SCRATCH DATABASE ONLY (never run on Supabase).
-- Run by supabase/tests/run_tests.sh on a database that has the three Step 2 migrations and the local bootstrap applied.
-- The runner exports STEP3_SEED, STEP3_REMOVE and STEP3_VERIFY (paths of the three seed/ files); they are read below.
-- Prints one PASS/FAIL line per assertion; the runner checks the total.

\set seedsql   `cat "$STEP3_SEED"`
\set removesql `cat "$STEP3_REMOVE"`
\set verifysql `cat "$STEP3_VERIFY"`

create schema t;
create table t.results(n serial, label text, ok boolean, detail text);
create table t.scripts(name text primary key, body text not null);
insert into t.scripts values ('seed', :'seedsql'), ('remove', :'removesql');
create table t.vars(k text primary key, v text);

create function t.rec(p_label text, p_ok boolean, p_detail text) returns void language sql as $$
  insert into t.results(label, ok, detail) values (p_label, coalesce(p_ok, false), p_detail) $$;

-- runs text in a sub-transaction; returns 'ok' or 'ERR <sqlstate> <message>'
create function t.run_text(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok';
exception when others then return 'ERR ' || sqlstate || ' ' || sqlerrm; end $$;

create function t.run_as(p_role text, p_sql text) returns text language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  begin execute p_sql; reset role; return 'ok';
  exception when others then reset role; return 'ERR ' || sqlstate || ' ' || sqlerrm; end;
end $$;

create function t.exec(p_sql text) returns void language plpgsql as $$ begin execute p_sql; end $$;

create function t.count(p_label text, p_role text, p_query text, p_expected int) returns void language plpgsql as $$
declare n int;
begin
  execute format('set local role %I', p_role);
  begin execute 'select count(*) from (' || p_query || ') q' into n; reset role;
  exception when others then reset role; perform t.rec(p_label, false, sqlstate || ' ' || sqlerrm); return; end;
  perform t.rec(p_label, n = p_expected, 'got ' || n || ', expected ' || p_expected);
end $$;

create function t.err(p_label text, p_role text, p_sql text, p_state text) returns void language plpgsql as $$
declare r text := t.run_as(p_role, p_sql);
begin perform t.rec(p_label, r like 'ERR ' || p_state || '%', r); end $$;

create function t.val(p_label text, p_query text, p_expected text) returns void language plpgsql as $$
declare v text;
begin execute p_query into v; perform t.rec(p_label, v is not distinct from p_expected, 'got ' || coalesce(v, 'NULL') || ', expected ' || p_expected); end $$;

-- fingerprints
create function t.fp() returns text language sql as $$   -- every row of every table the seed can touch, timestamps included
  select md5(
    coalesce((select string_agg(x::text, '|' order by x::text) from public.cities x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.cuisines x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.restaurants x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.restaurant_hours x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.dishes x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.restaurant_media x), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x::text) from public.app_environment x), '')) $$;
create function t.fp_content() returns text language sql as $$   -- Step 3 rows without timestamps
  select md5(
    coalesce((select string_agg((to_jsonb(x) - 'created_at' - 'updated_at')::text, '|' order by x.id) from public.cities x where x.slug = 'parnu-demo'), '') || '#' ||
    coalesce((select string_agg((to_jsonb(x) - 'created_at' - 'updated_at' - 'published_at')::text, '|' order by x.id) from public.restaurants x where x.slug like 'demo-%'), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x.restaurant_id, x.weekday) from public.restaurant_hours x), '') || '#' ||
    coalesce((select string_agg((to_jsonb(x) - 'created_at' - 'updated_at')::text, '|' order by x.id) from public.dishes x where x.slug like 'demo-%'), '')) $$;
create function t.fp_ctrl() returns text language sql as $$   -- the control rows that Step 3 must never touch
  select md5(
    coalesce((select string_agg(x::text, '|' order by x.id) from public.cities x where x.slug like 'ctrl%'), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x.id) from public.cuisines x where x.slug like 'ctrl%'), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x.id) from public.restaurants x where x.slug like 'ctrl%'), '') || '#' ||
    coalesce((select string_agg(x::text, '|' order by x.id) from public.dishes x where x.slug like 'ctrl%'), '')) $$;

-- A case runs inside a sub-transaction that is always rolled back:
--   setup (as superuser), then the script, then an optional boolean check.
--   p_expect = 'ok'   : the script must succeed and the check must be true.
--   p_expect = <like> : the script must fail with a matching message AND leave every row untouched.
create function t.case(p_label text, p_setup text, p_run text, p_expect text, p_check text default null)
returns void language plpgsql as $$
declare msg text := 'NOT RUN'; f1 text; f2 text; chk boolean := true; good boolean;
begin
  begin
    execute p_setup;
    f1 := t.fp();
    begin execute p_run; msg := 'ok'; exception when others then msg := sqlerrm; end;
    f2 := t.fp();
    if p_check is not null then execute p_check into chk; end if;
    raise exception 'T-CASE-DONE';
  exception when others then
    if sqlerrm <> 'T-CASE-DONE' then msg := 'HARNESS ERROR: ' || sqlerrm; end if;
  end;
  if p_expect = 'ok' then good := msg = 'ok' and chk;
  else good := msg like p_expect and f1 = f2 and coalesce(chk, true); end if;
  perform t.rec(p_label, good, left(msg, 180) || case when p_expect <> 'ok' then ' | untouched=' || (f1 = f2) else '' end || ' | check=' || coalesce(chk::text, '-'));
end $$;

-- ---------- fixtures ----------
update public.app_environment set name = 'development';
insert into public.cities(id, slug, name, country_code, lat, lng, timezone, is_demo)
  values ('00000000-0000-0000-0000-0000000000c1', 'ctrl-city', 'Control city', 'EE', 58.0, 24.0, 'Europe/Tallinn', false);
insert into public.cuisines(id, slug, name) values ('00000000-0000-0000-0000-0000000000f1', 'ctrl-cuisine', 'Control cuisine');
insert into public.restaurants(id, slug, name, city_id, timezone, status, is_demo)
  values ('00000000-0000-0000-0000-0000000000a1', 'ctrl-draft', 'Control draft', '00000000-0000-0000-0000-0000000000c1', 'Europe/Tallinn', 'draft', false);
insert into public.dishes(id, restaurant_id, slug, name, menu_category, price, is_demo)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'ctrl-dish', 'Control dish', 'Mains', 1, false);
insert into t.vars values ('ctrl', t.fp_ctrl()), ('empty', t.fp());

-- shorthand ids used below
--   city 3c17a000-0000-4000-8000-000000000001, restaurants ...000000000101-106, dishes ...000000000201-224, cuisines ...000000000301-306

-- ---------- 1. roles and environment guards (empty state) ----------
select t.rec('seed: ' || r, t.run_as(r, (select body from t.scripts where name = 'seed')) like 'ERR 42501%STEP3 ABORT: run as role postgres%', t.run_as(r, (select body from t.scripts where name = 'seed')))
  from unnest(array['anon', 'authenticated', 'service_role']) r;
select t.rec('remove: ' || r, t.run_as(r, (select body from t.scripts where name = 'remove')) like 'ERR 42501%STEP3 ABORT: run as role postgres%', t.run_as(r, (select body from t.scripts where name = 'remove')))
  from unnest(array['anon', 'authenticated', 'service_role']) r;
select t.val('guards on empty state left the database untouched', 'select t.fp()', (select v from t.vars where k = 'empty'));

do $$
declare s record; g record;
begin
  for s in select * from t.scripts loop
    for g in select * from (values
      ('marker is production',          $q$update public.app_environment set name = 'production'$q$,                      '%app_environment must hold exactly one row with name = development (rows = 1, name = production)%'),
      ('marker row missing',            $q$delete from public.app_environment$q$,                                          '%app_environment must hold exactly one row with name = development (rows = 0%'),
      ('session_replication_role = replica', $q$set local session_replication_role = replica$q$,                           '%session_replication_role must be origin%'),
      ('demo guard trigger disabled',   $q$alter table public.restaurants disable trigger restaurants_assert_demo$q$,      '%demo guard triggers are not all present and enabled%'),
      ('city guard trigger disabled',   $q$alter table public.cities disable trigger cities_assert_demo$q$,                '%demo guard triggers are not all present and enabled%'),
      ('dish consistency trigger disabled', $q$alter table public.dishes disable trigger dishes_demo_consistency$q$,        '%demo guard triggers are not all present and enabled%')
    ) as v(label, setup, pattern) loop
      perform t.case(s.name || ' aborts (empty state): ' || g.label, g.setup, s.body, g.pattern);
    end loop;
  end loop;
end $$;

-- the database itself refuses demo rows while the marker says production (backstop, independent of the scripts)
select t.val('backstop: marker production -> a demo city insert is refused (23514)',
  $q$select (t.run_text($x$ update public.app_environment set name = 'production';
      insert into public.cities(slug, name, country_code, lat, lng, timezone, is_demo) values ('bk-demo','Backstop','EE',1,1,'Europe/Tallinn', true) $x$)) like 'ERR 23514%'$q$, 'true');

-- ---------- 2. Guard 1 (seed): identity conflicts on the empty state ----------
do $$
declare g record;
begin
  for g in select * from (values
    ('non-demo restaurant holds a seed slug',
       $q$insert into public.restaurants(slug, name, city_id, timezone, is_demo) values ('demo-green-pier', 'Foreign', '00000000-0000-0000-0000-0000000000c1', 'Europe/Tallinn', false)$q$,
       '%identity conflict on restaurants: restaurant demo-green-pier%'),
    ('non-demo restaurant holds a seed id (other slug)',
       $q$insert into public.restaurants(id, slug, name, city_id, timezone, is_demo) values ('3c17a000-0000-4000-8000-000000000103', 'foreign-slug', 'Foreign', '00000000-0000-0000-0000-0000000000c1', 'Europe/Tallinn', false)$q$,
       '%identity conflict on restaurants: restaurant foreign-slug%'),
    ('non-demo dish holds a seed slug',
       $q$insert into public.dishes(slug, restaurant_id, name, menu_category, price, is_demo) values ('demo-dune-bakery-flat-white', '00000000-0000-0000-0000-0000000000a1', 'Foreign', 'Drinks', 1, false)$q$,
       '%identity conflict on dishes: dish demo-dune-bakery-flat-white%'),
    ('city with the seed slug and another id',
       $q$insert into public.cities(slug, name, country_code, lat, lng, timezone, is_demo) values ('parnu-demo', 'Other', 'EE', 1, 1, 'Europe/Tallinn', true)$q$,
       '%identity conflict on cities: city parnu-demo%'),
    ('city with the seed id and another slug',
       $q$insert into public.cities(id, slug, name, country_code, lat, lng, timezone, is_demo) values ('3c17a000-0000-4000-8000-000000000001', 'other-slug', 'Other', 'EE', 1, 1, 'Europe/Tallinn', true)$q$,
       '%identity conflict on cities: city other-slug%'),
    ('non-demo city with the seed id and slug',
       $q$insert into public.cities(id, slug, name, country_code, lat, lng, timezone, is_demo) values ('3c17a000-0000-4000-8000-000000000001', 'parnu-demo', 'Pärnu', 'EE', 58.386, 24.497, 'Europe/Tallinn', false)$q$,
       '%identity conflict on cities: city parnu-demo%'),
    ('cuisine with a seed id and another slug',
       $q$insert into public.cuisines(id, slug, name) values ('3c17a000-0000-4000-8000-000000000301', 'wrong-slug', 'Wrong')$q$,
       '%identity conflict on cuisines: cuisine wrong-slug%')
  ) as v(label, setup, pattern) loop
    perform t.case('seed aborts, nothing written (empty state): ' || g.label, g.setup, (select body from t.scripts where name = 'seed'), g.pattern);
  end loop;
end $$;

-- ---------- 3. first seed ----------
select t.rec('seed run 1 succeeds', t.run_text(:'seedsql') = 'ok', '');
select t.val('city rows (demo)',                    $q$select count(*) from public.cities where is_demo$q$, '1');
select t.val('city is Pärnu / parnu-demo / EE / Europe/Tallinn', $q$select name || '/' || slug || '/' || country_code || '/' || timezone from public.cities where is_demo$q$, 'Pärnu/parnu-demo/EE/Europe/Tallinn');
select t.val('city bounds are null',                $q$select (bounds_north is null and bounds_south is null and bounds_east is null and bounds_west is null)::text from public.cities where is_demo$q$, 'true');
select t.val('restaurants (demo)',                  $q$select count(*) from public.restaurants where is_demo$q$, '6');
select t.val('restaurants all published',           $q$select count(*) from public.restaurants where is_demo and status = 'published' and archived_at is null$q$, '6');
select t.val('opening-hours rows',                  $q$select count(*) from public.restaurant_hours$q$, '42');
select t.val('closed days',                         $q$select count(*) from public.restaurant_hours where is_closed$q$, '4');
select t.val('dishes (demo)',                       $q$select count(*) from public.dishes where is_demo$q$, '24');
select t.val('dish categories used',                $q$select count(distinct menu_category) from public.dishes where is_demo$q$, '5');
select t.val('unavailable dishes',                  $q$select count(*) from public.dishes where is_demo and not is_available$q$, '1');
select t.val('media rows',                          $q$select count(*) from public.restaurant_media$q$, '0');
select t.val('cuisines (6 seeded + 1 control)',     $q$select count(*) from public.cuisines$q$, '7');
select t.val('every restaurant/dish is_demo equals its parent',
  $q$select count(*) from (select r.id from public.restaurants r join public.cities c on c.id = r.city_id where r.is_demo <> c.is_demo
        union all select d.id from public.dishes d join public.restaurants r on r.id = d.restaurant_id where d.is_demo <> r.is_demo) q$q$, '0');
select t.val('descriptions are English (default_locale en everywhere)', $q$select count(*) from public.restaurants where is_demo and default_locale <> 'en'$q$, '0');
select t.val('real stats columns untouched (rating_avg null, review_count 0, follower_count 0)',
  $q$select count(*) from public.restaurants where is_demo and (rating_avg is not null or review_count <> 0 or follower_count <> 0)$q$, '0');
select t.val('demo ratings live only in *_seed columns',
  $q$select count(*) from public.restaurants where is_demo and (rating_seed is null or review_count_seed is null or follower_count_seed is null)$q$, '0');
select t.val('no website, e-mail or phone',        $q$select count(*) from public.restaurants where is_demo and (contact_email is not null or contact_phone is not null or website_url is not null)$q$, '0');
select t.val('every restaurant description says it is fictional',
  $q$select count(*) from public.restaurants where description like '%Fictional demo venue. Location is synthetic.'$q$, '6');
select t.val('fixed ids are used (restaurants 101..106, dishes 201..224)',
  $q$select (select count(*) from public.restaurants where id::text ~ '^3c17a000-0000-4000-8000-0000000001(0[1-6])$') + (select count(*) from public.dishes where id::text ~ '^3c17a000-0000-4000-8000-0000000002(0[1-9]|1[0-9]|2[0-4])$')$q$, '30');
select t.val('legacy_key is step3:<slug> on all 30 rows',
  $q$select (select count(*) from public.restaurants where legacy_key = 'step3:' || slug) + (select count(*) from public.dishes where legacy_key = 'step3:' || slug)$q$, '30');
select t.val('control rows untouched by the seed', 'select t.fp_ctrl()', (select v from t.vars where k = 'ctrl'));
insert into t.vars values ('seeded', t.fp()), ('seeded_content', t.fp_content());

-- ---------- 4. verify report ----------
select t.rec('verify report runs', t.run_text('create temp table v_a as ' || :'verifysql') = 'ok', '');
select t.val('verify report: SUMMARY row is PASS', $q$select status from v_a where section = 'SUMMARY'$q$, 'PASS');
select t.val('verify report: 22 automatic checks, all PASS', $q$select count(*) filter (where status = 'PASS') || '/' || count(*) from v_a where section = 'A'$q$, '22/22');
select t.val('verify report: 0 FAIL rows', $q$select count(*) from v_a where status = 'FAIL'$q$, '0');
select t.val('verify report: section B rows are REVIEW only', $q$select count(*) from v_a where section = 'B' and status <> 'REVIEW'$q$, '0');
select t.val('verify report: has the 4 columns', $q$select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = 'v_a'::regclass and attnum > 0$q$, 'section,check_name,actual_value,status');
drop table v_a;

-- ---------- 5. second seed is idempotent ----------
select t.rec('seed run 2 succeeds', t.run_text(:'seedsql') = 'ok', '');
select t.val('second seed changed no row at all (timestamps included)', 'select t.fp()', (select v from t.vars where k = 'seeded'));
select t.val('second seed did not touch updated_at (updated_at = created_at on every Step 3 row)',
  $q$select (select count(*) from public.restaurants where is_demo and updated_at <> created_at)
          + (select count(*) from public.dishes where is_demo and updated_at <> created_at)
          + (select count(*) from public.cities where is_demo and updated_at <> created_at)$q$, '0');
select t.val('still 1 / 6 / 42 / 24 (no duplicates)',
  $q$select (select count(*) from public.cities where is_demo) || '/' || (select count(*) from public.restaurants where is_demo) || '/' || (select count(*) from public.restaurant_hours) || '/' || (select count(*) from public.dishes where is_demo)$q$, '1/6/42/24');
select t.val('control rows untouched after the second seed', 'select t.fp_ctrl()', (select v from t.vars where k = 'ctrl'));

-- a drifted Development copy is repaired, and only that copy changes
select t.case('seed repairs tampered content (restaurant, dish, hours, city) and nothing else',
  $q$update public.restaurants set name = 'Tampered', tagline = 'x', price_level = 4, tags = '{}' where slug = 'demo-green-pier';
     update public.dishes set name = 'Tampered', price = 99, is_available = false where slug = 'demo-green-pier-chia-berry-pudding';
     update public.restaurant_hours set opens = '01:00', closes = '02:00' where restaurant_id = '3c17a000-0000-4000-8000-000000000106' and weekday = 3;
     update public.cities set name = 'Tampered' where slug = 'parnu-demo'$q$,
  (select body from t.scripts where name = 'seed'), 'ok',
  $q$select t.fp_content() = (select v from t.vars where k = 'seeded_content')$q$);
select t.case('seed keeps published_at and every lifecycle column of existing rows while it repairs content',
  $q$update public.restaurants set name = 'Tampered', published_at = '2020-01-01 00:00:00+00' where slug = 'demo-paper-lantern'$q$,
  (select body from t.scripts where name = 'seed'), 'ok',
  $q$select (select published_at = '2020-01-01 00:00:00+00' and name = 'Paper Lantern' and status = 'published' and archived_at is null and suspended_at is null
               from public.restaurants where slug = 'demo-paper-lantern')$q$);

-- I4: the seed never restores lifecycle state; it aborts and writes nothing
do $$
declare g record;
begin
  for g in select * from (values
    ('archived restaurant',
       $q$update public.restaurants set status = 'suspended', suspended_at = now(), archived_at = now() where slug = 'demo-paper-lantern'$q$,
       '%STEP3 ABORT: Step 3 restaurants are not published and active: restaurant demo-paper-lantern (status suspended, archived yes, suspended yes, published_at yes)%run step3_demo_remove.sql first%'),
    ('suspended restaurant',
       $q$update public.restaurants set status = 'suspended', suspended_at = now() where slug = 'demo-dune-bakery'$q$,
       '%STEP3 ABORT: Step 3 restaurants are not published and active: restaurant demo-dune-bakery (status suspended, archived no, suspended yes, published_at yes)%'),
    ('draft restaurant',
       $q$update public.restaurants set status = 'draft' where slug = 'demo-green-pier'$q$,
       '%STEP3 ABORT: Step 3 restaurants are not published and active: restaurant demo-green-pier (status draft%'),
    ('published restaurant with suspended_at set',
       $q$update public.restaurants set suspended_at = now() where slug = 'demo-rye-street-kitchen'$q$,
       '%STEP3 ABORT: Step 3 restaurants are not published and active: restaurant demo-rye-street-kitchen (status published, archived no, suspended yes%'),
    ('archived dish',
       $q$update public.dishes set archived_at = now() where slug = 'demo-tide-and-timber-sea-buckthorn-panna-cotta'$q$,
       '%STEP3 ABORT: Step 3 dishes are archived: dish demo-tide-and-timber-sea-buckthorn-panna-cotta%run step3_demo_remove.sql first%'),
    ('lifecycle problem together with a content drift (nothing is repaired either)',
       $q$update public.restaurants set status = 'suspended', suspended_at = now() where slug = 'demo-dune-bakery'; update public.restaurants set name = 'Tampered' where slug = 'demo-green-pier'$q$,
       '%STEP3 ABORT: Step 3 restaurants are not published and active%')
  ) as v(label, setup, pattern) loop
    perform t.case('seed aborts, every row untouched (does not restore lifecycle state): ' || g.label, g.setup, (select body from t.scripts where name = 'seed'), g.pattern);
  end loop;
end $$;
-- the way back after such a state: remove, then seed
select t.case('removal still works on a suspended and archived Step 3 state, and a seed afterwards restores the original content',
  $q$update public.restaurants set status = 'suspended', suspended_at = now(), archived_at = now() where slug = 'demo-paper-lantern'; update public.dishes set archived_at = now() where slug = 'demo-tide-and-timber-sea-buckthorn-panna-cotta'$q$,
  (select body from t.scripts where name = 'remove') || E'\n;\n' || (select body from t.scripts where name = 'seed'), 'ok',
  $q$select t.fp_content() = (select v from t.vars where k = 'seeded_content')$q$);

-- ---------- 6. reads as anon / authenticated ----------
do $$ declare r text; begin foreach r in array array['anon', 'authenticated'] loop
  perform t.count(r || ': demo restaurants visible', r, $q$select id from public.restaurants$q$, 6);
  perform t.count(r || ': opening hours visible', r, $q$select 1 from public.restaurant_hours$q$, 42);
  perform t.count(r || ': dishes visible (the unavailable one included)', r, $q$select id from public.dishes$q$, 24);
  perform t.count(r || ': unavailable dish visible', r, $q$select id from public.dishes where not is_available$q$, 1);
  perform t.count(r || ': media visible', r, $q$select 1 from public.restaurant_media$q$, 0);
  perform t.count(r || ': cities visible (control + Pärnu)', r, $q$select id from public.cities$q$, 2);
  perform t.count(r || ': demo flag is readable on restaurants', r, $q$select 1 from public.restaurants where is_demo$q$, 6);
  perform t.count(r || ': seed ratings are readable only as *_seed values', r, $q$select 1 from public.restaurants where rating_seed is not null and rating_avg is null$q$, 6);
  perform t.err(r || ': cannot read app_environment', r, $q$select * from public.app_environment$q$, '42501');
  perform t.err(r || ': cannot read archived_at', r, $q$select archived_at from public.restaurants$q$, '42501');
  perform t.err(r || ': cannot insert', r, $q$insert into public.cuisines(slug, name) values ('zz', 'zz')$q$, '42501');
  perform t.err(r || ': cannot update', r, $q$update public.restaurants set name = 'x'$q$, '42501');
  perform t.err(r || ': cannot delete', r, $q$delete from public.dishes$q$, '42501');
end loop; end $$;
select t.val('reads left every row untouched', 'select t.fp()', (select v from t.vars where k = 'seeded'));

-- ---------- 7. Guard 1 and Guard 2 on the seeded state: both scripts must abort and leave every row untouched ----------
do $$
declare s record; g record;
begin
  for s in select * from t.scripts loop
    for g in select * from (values
      ('marker is production',          $q$update public.app_environment set name = 'production'$q$,                   '%app_environment must hold exactly one row%'),
      ('marker row missing',            $q$delete from public.app_environment$q$,                                       '%app_environment must hold exactly one row%'),
      ('session_replication_role = replica', $q$set local session_replication_role = replica$q$,                        '%session_replication_role must be origin%'),
      ('demo guard trigger disabled',   $q$alter table public.dishes disable trigger dishes_assert_demo$q$,              '%demo guard triggers are not all present and enabled%'),
      ('restaurant legacy_key differs', $q$update public.restaurants set legacy_key = 'step3:other' where id = '3c17a000-0000-4000-8000-000000000102'$q$,
                                        '%identity conflict on restaurants: restaurant demo-dune-bakery%'),
      ('restaurant slug differs',       $q$update public.restaurants set slug = 'demo-renamed' where id = '3c17a000-0000-4000-8000-000000000103'$q$,
                                        '%identity conflict on restaurants: restaurant demo-renamed%'),
      ('dish slug differs',             $q$update public.dishes set slug = 'demo-renamed-dish' where id = '3c17a000-0000-4000-8000-000000000205'$q$,
                                        '%identity conflict on dishes: dish demo-renamed-dish%'),
      ('dish legacy_key differs',       $q$update public.dishes set legacy_key = 'step3:other' where id = '3c17a000-0000-4000-8000-000000000207'$q$,
                                        '%identity conflict on dishes: dish %'),
      ('city slug differs',             $q$update public.cities set slug = 'parnu-other' where id = '3c17a000-0000-4000-8000-000000000001'$q$,
                                        '%identity conflict on cities: city parnu-other%'),
      ('foreign dish holds a seed slug (seed dish replaced)',
        $q$delete from public.dishes where id = '3c17a000-0000-4000-8000-000000000201';
           insert into public.dishes(restaurant_id, slug, name, menu_category, price, is_demo) values ('3c17a000-0000-4000-8000-000000000101', 'demo-tide-and-timber-smoked-herring-on-rye', 'Foreign', 'Starters', 1, true)$q$,
                                        '%identity conflict on dishes: dish demo-tide-and-timber-smoked-herring-on-rye%'),
      ('foreign restaurant holds a seed legacy_key (seed restaurant replaced)',
        $q$delete from public.dishes where restaurant_id = '3c17a000-0000-4000-8000-000000000106';
           delete from public.restaurants where id = '3c17a000-0000-4000-8000-000000000106';
           insert into public.restaurants(slug, legacy_key, name, city_id, timezone, is_demo) values ('foreign-green', 'step3:demo-green-pier', 'Foreign', '3c17a000-0000-4000-8000-000000000001', 'Europe/Tallinn', true)$q$,
                                        '%identity conflict on restaurants: restaurant foreign-green%'),
      ('unexpected dish under a Step 3 restaurant',
        $q$insert into public.dishes(restaurant_id, slug, name, menu_category, price, is_demo) values ('3c17a000-0000-4000-8000-000000000104', 'extra-dish', 'Extra', 'Mains', 1, true)$q$,
                                        '%unexpected dishes under Step 3 restaurants: dish extra-dish%'),
      ('media row under a Step 3 restaurant',
        $q$insert into public.restaurant_media(restaurant_id, kind, status, staging_path, is_demo) values ('3c17a000-0000-4000-8000-000000000105', 'gallery', 'staging', 's/x', true)$q$,
                                        '%media rows exist under Step 3 restaurants%'),
      ('unexpected restaurant in the Step 3 city',
        $q$insert into public.restaurants(slug, name, city_id, timezone, is_demo) values ('extra-restaurant', 'Extra', '3c17a000-0000-4000-8000-000000000001', 'Europe/Tallinn', true)$q$,
                                        '%unexpected restaurants in the Step 3 city: restaurant extra-restaurant%')
    ) as v(label, setup, pattern) loop
      perform t.case(s.name || ' aborts, every row untouched: ' || g.label, g.setup, s.body, g.pattern);
    end loop;
  end loop;
end $$;

-- ---------- 8. Guard 2 only: dependents in other tables (cascade side effects) ----------
do $$
declare g record;
begin
  for g in select * from (values
    ('unknown table references a Step 3 restaurant',
       $q$create table public.t_dep(restaurant_id uuid references public.restaurants(id)); insert into public.t_dep values ('3c17a000-0000-4000-8000-000000000102')$q$,
       '%1 row(s) in t_dep depend on Step 3 records in restaurants; nothing was deleted%'),
    ('unknown table references a Step 3 dish',
       $q$create table public.t_dep(dish_id uuid references public.dishes(id)); insert into public.t_dep values ('3c17a000-0000-4000-8000-000000000210')$q$,
       '%1 row(s) in t_dep depend on Step 3 records in dishes; nothing was deleted%'),
    ('unknown table references the Step 3 city',
       $q$create table public.t_dep(city_id uuid references public.cities(id)); insert into public.t_dep values ('3c17a000-0000-4000-8000-000000000001')$q$,
       '%1 row(s) in t_dep depend on Step 3 records in cities; nothing was deleted%'),
    ('unknown table with a composite key references a Step 3 dish',
       $q$create table public.t_dep(dish_id uuid, restaurant_id uuid, foreign key (dish_id, restaurant_id) references public.dishes(id, restaurant_id));
          insert into public.t_dep values ('3c17a000-0000-4000-8000-000000000224', '3c17a000-0000-4000-8000-000000000106')$q$,
       '%row(s) in t_dep depend on Step 3 records in dishes%')
  ) as v(label, setup, pattern) loop
    perform t.case('remove aborts before the first DELETE: ' || g.label, g.setup, (select body from t.scripts where name = 'remove'), g.pattern);
  end loop;
end $$;
-- a dependent that points at NON-Step-3 rows is harmless
select t.case('remove ignores dependents of non-Step-3 rows and leaves other demo data alone',
  $q$create table public.t_dep(restaurant_id uuid references public.restaurants(id)); insert into public.t_dep values ('00000000-0000-0000-0000-0000000000a1');
     insert into public.cities(id, slug, name, country_code, lat, lng, timezone, is_demo) values ('00000000-0000-0000-0000-0000000000c9', 'other-demo-city', 'Other', 'EE', 1, 1, 'Europe/Tallinn', true);
     insert into public.restaurants(id, slug, name, city_id, timezone, is_demo) values ('00000000-0000-0000-0000-0000000000a9', 'other-demo-rest', 'Other', '00000000-0000-0000-0000-0000000000c9', 'Europe/Tallinn', true)$q$,
  (select body from t.scripts where name = 'remove'), 'ok',
  $q$select (select count(*) from public.restaurants where slug like 'demo-%') = 0
        and (select count(*) from public.restaurants where slug in ('other-demo-rest', 'ctrl-draft')) = 2
        and (select count(*) from public.cities where slug in ('other-demo-city', 'ctrl-city')) = 2
        and (select count(*) from public.t_dep) = 1$q$);

-- ---------- 9. removal, twice; seed again ----------
select t.rec('removal run 1 succeeds', t.run_text(:'removesql') = 'ok', '');
select t.val('removal: Step 3 rows are gone (1/6/42/24 -> 0)',
  $q$select (select count(*) from public.cities where is_demo) || '/' || (select count(*) from public.restaurants) || '/' || (select count(*) from public.restaurant_hours) || '/' || (select count(*) from public.dishes where is_demo)$q$, '0/1/0/0');
select t.val('removal: only the control restaurant and dish remain', $q$select (select string_agg(slug, ',') from public.restaurants) || '+' || (select string_agg(slug, ',') from public.dishes)$q$, 'ctrl-draft+ctrl-dish');
select t.val('removal: control rows untouched', 'select t.fp_ctrl()', (select v from t.vars where k = 'ctrl'));
select t.val('removal: cuisines are kept (shared reference data)', $q$select count(*) from public.cuisines$q$, '7');
select t.val('removal: back to the pre-seed state except the 6 kept cuisines',
  $q$select (select count(*) from public.cities) || '/' || (select count(*) from public.restaurants) || '/' || (select count(*) from public.dishes) || '/' || (select count(*) from public.restaurant_media)$q$, '1/1/1/0');
insert into t.vars values ('removed', t.fp());
select t.rec('removal run 2 succeeds (nothing to delete)', t.run_text(:'removesql') = 'ok', '');
select t.val('removal run 2 changed nothing', 'select t.fp()', (select v from t.vars where k = 'removed'));
select t.rec('seed after removal succeeds', t.run_text(:'seedsql') = 'ok', '');
select t.val('seed after removal restores identical content', 'select t.fp_content()', (select v from t.vars where k = 'seeded_content'));
select t.val('seed after removal: 1 / 6 / 42 / 24',
  $q$select (select count(*) from public.cities where is_demo) || '/' || (select count(*) from public.restaurants where is_demo) || '/' || (select count(*) from public.restaurant_hours) || '/' || (select count(*) from public.dishes where is_demo)$q$, '1/6/42/24');
select t.val('control rows untouched at the end', 'select t.fp_ctrl()', (select v from t.vars where k = 'ctrl'));
select t.rec('verify report passes again after the re-seed', t.run_text('create temp table v_b as ' || :'verifysql') = 'ok', '');
select t.val('verify report after re-seed: 22/22 PASS, SUMMARY PASS',
  $q$select (select count(*) filter (where status = 'PASS') || '/' || count(*) from v_b where section = 'A') || ' ' || (select status from v_b where section = 'SUMMARY')$q$, '22/22 PASS');
drop table v_b;
-- the seeded state is intentionally left in place: the runner runs step2_verify.sql and the report on it next

select case when ok then 'PASS' else 'FAIL' end as r, label, case when ok then '' else detail end as detail from t.results order by n;
select 'TOTAL ' || count(*) || ', PASS ' || count(*) filter (where ok) || ', FAIL ' || count(*) filter (where not ok) from t.results;
