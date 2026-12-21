-- DESIGN DRAFT TESTS. Run as superuser against a scratch database that has had the
-- three design migrations applied. Prints one PASS/FAIL line per assertion.
create schema t;
create table t.results(n serial, label text, ok boolean, detail text);

create function t.run_as(p_role text, p_stmt text) returns text language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  begin execute p_stmt; reset role; return 'ok';
  exception when others then reset role; return 'ERR ' || sqlstate || ' ' || sqlerrm; end;
end $$;

create function t.ok(p_label text, p_role text, p_stmt text) returns void language plpgsql as $$
declare r text := t.run_as(p_role, p_stmt);
begin insert into t.results(label, ok, detail) values (p_label, r = 'ok', r); end $$;

create function t.err(p_label text, p_role text, p_stmt text, p_state text) returns void language plpgsql as $$
declare r text := t.run_as(p_role, p_stmt);
begin insert into t.results(label, ok, detail) values (p_label, r like 'ERR ' || p_state || '%', r); end $$;

create function t.count(p_label text, p_role text, p_query text, p_expected int) returns void language plpgsql as $$
declare n int;
begin
  execute format('set local role %I', p_role);
  begin execute 'select count(*) from (' || p_query || ') q' into n; reset role;
  exception when others then reset role; insert into t.results(label, ok, detail) values (p_label, false, sqlstate||' '||sqlerrm); return; end;
  insert into t.results(label, ok, detail) values (p_label, n = p_expected, 'got ' || n || ', expected ' || p_expected);
end $$;

-- ---------- fixtures (superuser) ----------
update public.app_environment set name = 'development';
insert into public.cities(id, slug, name, country_code, lat, lng, timezone, is_demo) values
  ('00000000-0000-0000-0000-0000000000c1','testville','Testville','EE', 58.0, 24.0, 'Europe/Tallinn', false),
  ('00000000-0000-0000-0000-0000000000c2','demo-city','Demo City','EE', 59.0, 25.0, 'Europe/Tallinn', true);
insert into public.cities(slug, name, country_code, lat, lng, timezone, is_active) values ('inactive','Inactive','EE',1,1,'Europe/Tallinn',false);
insert into public.cuisines(slug, name) values ('nordic','Nordic');
insert into public.restaurants(id, slug, name, city_id, timezone, status, published_at, lat, lng, address_line, is_demo) values
 ('00000000-0000-0000-0000-0000000000a1','r1','R1 published','00000000-0000-0000-0000-0000000000c1','Europe/Tallinn','published',now(),58.1,24.1,'Street 1',false),
 ('00000000-0000-0000-0000-0000000000a2','r2','R2 draft','00000000-0000-0000-0000-0000000000c1','Europe/Tallinn','draft',null,null,null,null,false),
 ('00000000-0000-0000-0000-0000000000a3','r3','R3 suspended archived','00000000-0000-0000-0000-0000000000c1','Europe/Tallinn','suspended',null,null,null,null,false),
 ('00000000-0000-0000-0000-0000000000a4','r4','R4 demo published','00000000-0000-0000-0000-0000000000c2','Europe/Tallinn','published',now(),59.1,25.1,'Demo St 1',true);
update public.restaurants set archived_at = now() where slug = 'r3';
insert into public.restaurant_hours(restaurant_id, weekday, opens, closes) select id, 1, '09:00', '17:00' from public.restaurants;
insert into public.dishes(id, restaurant_id, slug, name, menu_category, price, is_available, archived_at, is_demo) values
 ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000a1','d1','D1 available','Mains',10,true,null,false),
 ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000a1','d2','D2 UNAVAILABLE','Mains',10,false,null,false),
 ('00000000-0000-0000-0000-0000000000d3','00000000-0000-0000-0000-0000000000a1','d3','D3 archived','Mains',10,true,now(),false),
 ('00000000-0000-0000-0000-0000000000d4','00000000-0000-0000-0000-0000000000a2','d4','D4 of draft','Mains',10,true,null,false),
 ('00000000-0000-0000-0000-0000000000d5','00000000-0000-0000-0000-0000000000a4','d5','D5 demo','Mains',10,true,null,true);
insert into public.restaurant_media(id, restaurant_id, dish_id, kind, status, public_path, is_demo) values
 ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000a1',null,'cover','published','p/e1.webp',false),
 ('00000000-0000-0000-0000-0000000000e3','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000d1','dish_photo','published','p/e3.webp',false),
 ('00000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000d3','dish_photo','published','p/e4.webp',false),
 ('00000000-0000-0000-0000-0000000000e5','00000000-0000-0000-0000-0000000000a2',null,'cover','published','p/e5.webp',false);
insert into public.restaurant_media(restaurant_id, kind, status, staging_path) values ('00000000-0000-0000-0000-0000000000a1','gallery','staging','s/e2');
insert into public.restaurant_media(restaurant_id, kind, status, external_url, is_demo) values ('00000000-0000-0000-0000-0000000000a4','cover','published','https://example.com/x.jpg', true);

-- ---------- 1. real role behaviour (cross-table policies + column grants) ----------
do $$ declare r text; begin foreach r in array array['anon','authenticated'] loop
  perform t.count(r||': restaurants visible (published, non-archived only)', r, 'select id from public.restaurants', 2);
  perform t.count(r||': hours follow restaurant visibility (cross-table policy)', r, 'select 1 from public.restaurant_hours', 2);
  perform t.count(r||': dishes visible incl. UNAVAILABLE, excl. archived and draft-parent', r, 'select 1 from public.dishes', 3);
  perform t.count(r||': media visible (published, parent public, dish not archived)', r, 'select 1 from public.restaurant_media', 3);
  perform t.count(r||': cities active only', r, 'select 1 from public.cities', 2);
  perform t.count(r||': unavailable dish is readable', r, $q$select 1 from public.dishes where slug='d2'$q$, 1);
  perform t.err(r||': select * on restaurants denied (hidden columns)', r, 'select * from public.restaurants', '42501');
  perform t.err(r||': published_by hidden', r, 'select published_by from public.restaurants', '42501');
  perform t.err(r||': archived_at hidden on restaurants', r, 'select archived_at from public.restaurants', '42501');
  perform t.err(r||': archived_at hidden on dishes', r, 'select archived_at from public.dishes', '42501');
  perform t.err(r||': staging_path hidden', r, 'select staging_path from public.restaurant_media', '42501');
  perform t.err(r||': uploaded_by hidden', r, 'select uploaded_by from public.restaurant_media', '42501');
  perform t.err(r||': app_environment unreadable', r, 'select * from public.app_environment', '42501');
  perform t.ok(r||': whitelisted restaurant columns readable', r, 'select id, name, status, rating_avg, is_demo from public.restaurants');
  perform t.ok(r||': whitelisted media columns readable', r, 'select id, public_path, external_url, variants from public.restaurant_media');
  perform t.err(r||': insert denied (cities)', r, $q$insert into public.cities(slug,name,country_code,lat,lng,timezone) values ('z','Z','EE',1,1,'Europe/Tallinn')$q$, '42501');
  perform t.err(r||': insert denied (restaurants)', r, $q$insert into public.restaurants(slug,name,city_id,timezone) values ('zz','Z','00000000-0000-0000-0000-0000000000c1','Europe/Tallinn')$q$, '42501');
  perform t.err(r||': update denied (restaurants)', r, $q$update public.restaurants set name='x'$q$, '42501');
  perform t.err(r||': delete denied (dishes)', r, 'delete from public.dishes', '42501');
  perform t.err(r||': update denied (restaurant_media)', r, $q$update public.restaurant_media set alt_text='x'$q$, '42501');
  perform t.err(r||': truncate denied', r, 'truncate public.restaurants', '42501');
  perform t.err(r||': cannot create objects in private schema', r, 'create table private.x(i int)', '42501');
  perform t.err(r||': trigger/definer functions not callable', r, 'select private.assert_demo_allowed()', '42501');
  perform t.ok(r||': policy helper callable (needed by policies)', r, 'select private.restaurant_is_public(gen_random_uuid())');
end loop; end $$;
select t.ok('service_role can write', 'service_role', $q$update public.restaurants set tagline='ok' where slug='r1'$q$);
select t.count('service_role sees all restaurants', 'service_role', 'select 1 from public.restaurants', 4);

-- ---------- 2. demo consistency ----------
select t.err('real restaurant cannot be inserted into demo city', 'postgres', $q$insert into public.restaurants(slug,name,city_id,timezone) values ('bad1','B','00000000-0000-0000-0000-0000000000c2','Europe/Tallinn')$q$, '23514');
select t.err('real restaurant cannot MOVE to demo city', 'postgres', $q$update public.restaurants set city_id='00000000-0000-0000-0000-0000000000c2' where slug='r1'$q$, '23514');
select t.err('demo restaurant cannot MOVE to a real city', 'postgres', $q$update public.restaurants set city_id='00000000-0000-0000-0000-0000000000c1' where slug='r4'$q$, '23514');
select t.err('demo restaurant cannot be inserted into a real city', 'postgres', $q$insert into public.restaurants(slug,name,city_id,timezone,is_demo) values ('bad2','B','00000000-0000-0000-0000-0000000000c1','Europe/Tallinn',true)$q$, '23514');
select t.ok('demo restaurant may be inserted into a demo city', 'postgres', $q$insert into public.restaurants(slug,name,city_id,timezone,is_demo) values ('ok-demo','OK','00000000-0000-0000-0000-0000000000c2','Europe/Tallinn',true)$q$);
select t.err('restaurant is_demo cannot flip real->demo (children exist)', 'postgres', $q$update public.restaurants set is_demo=true where slug='r1'$q$, '23514');
select t.err('restaurant is_demo cannot flip demo->real', 'postgres', $q$update public.restaurants set is_demo=false where slug='r4'$q$, '23514');
select t.err('city is_demo cannot flip', 'postgres', $q$update public.cities set is_demo=true where slug='testville'$q$, '23514');
select t.err('city is_demo cannot flip demo->real', 'postgres', $q$update public.cities set is_demo=false where slug='demo-city'$q$, '23514');
select t.err('dish is_demo cannot flip', 'postgres', $q$update public.dishes set is_demo=true where slug='d1'$q$, '23514');
select t.err('media is_demo cannot flip', 'postgres', $q$update public.restaurant_media set is_demo=true where public_path='p/e1.webp'$q$, '23514');
select t.err('demo dish under real restaurant rejected', 'postgres', $q$insert into public.dishes(restaurant_id,slug,name,menu_category,price,is_demo) values ('00000000-0000-0000-0000-0000000000a1','bad-d','B','Mains',1,true)$q$, '23514');
select t.err('real dish under demo restaurant rejected', 'postgres', $q$insert into public.dishes(restaurant_id,slug,name,menu_category,price) values ('00000000-0000-0000-0000-0000000000a4','bad-d2','B','Mains',1)$q$, '23514');
select t.err('dish cannot move to another restaurant', 'postgres', $q$update public.dishes set restaurant_id='00000000-0000-0000-0000-0000000000a2' where slug='d1'$q$, '23514');
select t.err('media cannot move to another restaurant', 'postgres', $q$update public.restaurant_media set restaurant_id='00000000-0000-0000-0000-0000000000a2' where public_path='p/e1.webp'$q$, '23514');
select t.err('media is_demo must match restaurant (insert)', 'postgres', $q$insert into public.restaurant_media(restaurant_id,kind,status,external_url,is_demo) values ('00000000-0000-0000-0000-0000000000a1','cover','published','https://x.example/a.jpg',true)$q$, '23514');
select t.err('dish photo cannot reference another restaurant''s dish (composite FK)', 'postgres', $q$insert into public.restaurant_media(restaurant_id,dish_id,kind,status,public_path) values ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000d1','dish_photo','published','p/x')$q$, '23503');
-- environment guard
update public.app_environment set name = 'production';
select t.err('production blocks demo city insert', 'postgres', $q$insert into public.cities(slug,name,country_code,lat,lng,timezone,is_demo) values ('d2','D','EE',1,1,'Europe/Tallinn',true)$q$, '23514');
select t.err('production blocks demo restaurant insert', 'postgres', $q$insert into public.restaurants(slug,name,city_id,timezone,is_demo) values ('d3','D','00000000-0000-0000-0000-0000000000c2','Europe/Tallinn',true)$q$, '23514');
select t.ok('production still allows real inserts', 'postgres', $q$insert into public.cuisines(slug,name) values ('real-ok','Real')$q$);
update public.app_environment set name = 'development';

-- ---------- constraints ----------
select t.err('price_level 5', 'postgres', $q$update public.restaurants set price_level=5 where slug='r1'$q$, '23514');
select t.err('bad slug', 'postgres', $q$insert into public.cuisines(slug,name) values ('Bad Slug','x')$q$, '23514');
select t.err('invalid timezone (restaurant)', 'postgres', $q$update public.restaurants set timezone='Mars/Base' where slug='r1'$q$, '22023');
select t.err('invalid timezone (city insert)', 'postgres', $q$insert into public.cities(slug,name,country_code,lat,lng,timezone) values ('tz','T','EE',1,1,'Nowhere/City')$q$, '22023');
select t.err('lat out of range', 'postgres', $q$update public.restaurants set lat=91 where slug='r1'$q$, '23514');
select t.err('lat without lng', 'postgres', $q$update public.restaurants set lng=null where slug='r1'$q$, '23514');
select t.err('partial city bounds', 'postgres', $q$update public.cities set bounds_north=59 where slug='testville'$q$, '23514');
select t.ok('full valid city bounds', 'postgres', $q$update public.cities set bounds_north=58.5,bounds_south=57.5,bounds_east=24.5,bounds_west=23.5 where slug='testville'$q$);
select t.err('city bounds north<=south', 'postgres', $q$update public.cities set bounds_north=57 where slug='testville'$q$, '23514');
select t.err('published without coordinates', 'postgres', $q$update public.restaurants set status='published', published_at=now() where slug='r2'$q$, '23514');
select t.err('published without published_at', 'postgres', $q$update public.restaurants set published_at=null where slug='r1'$q$, '23514');
select t.err('review_count 0 with rating', 'postgres', $q$update public.restaurants set rating_avg=4 where slug='r1'$q$, '23514');
select t.err('review_count>0 without rating', 'postgres', $q$update public.restaurants set review_count=3 where slug='r1'$q$, '23514');
select t.err('real restaurant with rating_seed', 'postgres', $q$update public.restaurants set rating_seed=4.5 where slug='r1'$q$, '23514');
select t.err('real restaurant with legacy_key', 'postgres', $q$update public.restaurants set legacy_key='r-x' where slug='r1'$q$, '23514');
select t.ok('demo restaurant with seed + legacy_key', 'postgres', $q$update public.restaurants set rating_seed=4.5, review_count_seed=10, follower_count_seed=5, legacy_key='r-demo' where slug='r4'$q$);
select t.err('duplicate slug', 'postgres', $q$insert into public.cuisines(slug,name) values ('nordic','dup')$q$, '23505');
select t.err('hours opens>=closes', 'postgres', $q$update public.restaurant_hours set opens='18:00' where weekday=1$q$, '23514');
select t.err('hours weekday 7', 'postgres', $q$insert into public.restaurant_hours(restaurant_id,weekday,opens,closes) select id,7,'09:00','10:00' from public.restaurants limit 1$q$, '23514');
select t.err('closed day with times', 'postgres', $q$update public.restaurant_hours set is_closed=true$q$, '23514');
select t.err('negative price', 'postgres', $q$update public.dishes set price=-1 where slug='d1'$q$, '23514');
select t.err('real dish with rating_seed', 'postgres', $q$update public.dishes set rating_seed=4 where slug='d1'$q$, '23514');
select t.err('dish_photo without dish', 'postgres', $q$insert into public.restaurant_media(restaurant_id,kind,status) values ('00000000-0000-0000-0000-0000000000a1','dish_photo','staging')$q$, '23514');
select t.err('non-dish media with dish', 'postgres', $q$insert into public.restaurant_media(restaurant_id,dish_id,kind,status) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000d1','cover','staging')$q$, '23514');
select t.err('published media without location', 'postgres', $q$insert into public.restaurant_media(restaurant_id,kind,status) values ('00000000-0000-0000-0000-0000000000a1','cover','published')$q$, '23514');
select t.err('real media with external_url', 'postgres', $q$insert into public.restaurant_media(restaurant_id,kind,status,external_url) values ('00000000-0000-0000-0000-0000000000a1','cover','published','https://x.example/a.jpg')$q$, '23514');
select t.err('external_url must be https', 'postgres', $q$insert into public.restaurant_media(restaurant_id,kind,status,external_url,is_demo) values ('00000000-0000-0000-0000-0000000000a4','cover','published','http://x.example/a.jpg',true)$q$, '23514');
select t.err('removed status needs removed_at', 'postgres', $q$update public.restaurant_media set status='removed' where public_path='p/e1.webp'$q$, '23514');
select t.err('dish delete blocked while media references it', 'postgres', $q$delete from public.dishes where slug='d1'$q$, '23503');

-- ---------- URL validation ----------
do $$ declare u text; begin
  foreach u in array array[
    'https://example.com','http://example.com','https://www.example.com/','https://example.com/path/to?x=1&y=2#frag',
    'https://sub.example.co.uk:8443/a','https://example.com:1','https://example.com:80/x','https://example.com:65535/x','https://example.com:9999','https://www.pärnu.ee/menu','https://xn--prnu-ira.ee','https://exa-mple.com',
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c6?w=800&q=80','HTTPS://Example.COM/Path','https://example.com/a%20b'] loop
    perform t.ok('valid website_url: '||u, 'postgres', format('update public.restaurants set website_url=%L where slug=%L', u, 'r1'));
  end loop;
  foreach u in array array[
    'https://','http://','https://.','https://a','https://localhost','https:///x','https://example','https://exa mple.com',
    'https://example.com/a b','https://example.com@evil.com','https://user:pw@example.com','ftp://example.com','javascript:alert(1)',
    'example.com','//example.com','https://-bad.example.com','https://bad-.example.com','https://example..com','https://.example.com',
    'https://example.com.','https://example.com:','https://example.com:123456','https://example.com:65536','https://example.com:70000','https://example.com:99999','https://example.com:0','https://example.com:080','https://example.com:100000','https://example.c','https://192.168.0.1',
    E'https://example.com/a\nb','https://example.com\t','https://<script>.example.com',' https://example.com'] loop
    perform t.err('invalid website_url: '||replace(u,E'\n','\n'), 'postgres', format('update public.restaurants set website_url=%L where slug=%L', u, 'r1'), '23514');
  end loop;
  foreach u in array array['https://example.com:65535/x.jpg','https://example.com/x.jpg','https://images.unsplash.com/photo-1517248135467-4c7edcad34c6?w=800&q=80','https://cdn.example.co/a/b.webp'] loop
    perform t.ok('valid external_url: '||u, 'postgres', format('insert into public.restaurant_media(restaurant_id,kind,status,external_url,is_demo) values (%L,%L,%L,%L,true)', '00000000-0000-0000-0000-0000000000a4','gallery','published',u));
  end loop;
  foreach u in array array['https://','http://example.com/x.jpg','https://a','https://example.com@evil.com','https://exa mple.com/x.jpg','data:image/png;base64,AAAA','https://example.com:65536/x.jpg','https://example.com:0/x.jpg','https://example..com/x.jpg'] loop
    perform t.err('invalid external_url: '||u, 'postgres', format('insert into public.restaurant_media(restaurant_id,kind,status,external_url,is_demo) values (%L,%L,%L,%L,true)', '00000000-0000-0000-0000-0000000000a4','gallery','published',u), '23514');
  end loop;
end $$;

-- ---------- ownership / preflight ----------
select t.err('preflight rejects a non-postgres runner', 'service_role', $q$do $x$ begin if current_user <> 'postgres' then raise exception 'Run this migration as role postgres (current_user = %)', current_user; end if; end $x$$q$, 'P0001');
select t.ok('preflight accepts postgres', 'postgres', $q$do $x$ begin if current_user <> 'postgres' then raise exception 'x'; end if; end $x$$q$);
select t.err('anon cannot ALTER a private function', 'anon', 'alter function private.restaurant_is_public(uuid) set search_path = public', '42501');
select t.err('authenticated cannot DROP a private function', 'authenticated', 'drop function private.dish_is_public(uuid)', '42501');
select t.err('authenticated cannot CREATE OR REPLACE in private', 'authenticated', $q$create function private.evil() returns int language sql as 'select 1'$q$, '42501');
select t.err('anon cannot ALTER schema private', 'anon', 'alter schema private rename to private2', '42501');
select t.err('anon cannot ALTER a table (disable trigger)', 'anon', 'alter table public.dishes disable trigger user', '42501');
select t.err('anon cannot disable RLS', 'anon', 'alter table public.restaurants disable row level security', '42501');
select t.err('authenticated cannot change is_demo guard table', 'authenticated', $q$update public.app_environment set name='development'$q$, '42501');
select t.err('service_role cannot ALTER a private function (not owner)', 'service_role', 'alter function private.restaurant_is_public(uuid) set search_path = public', '42501');
do $$ declare n int; begin
  select count(*) into n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='private' and p.prosecdef and p.proowner::regrole::text <> 'postgres';
  insert into t.results(label, ok, detail) values ('every SECURITY DEFINER function owned by postgres', n = 0, n||' not owned'); end $$;


-- ---------- app_environment: only the owner may read or change the marker ----------
select t.err('service_role cannot SELECT app_environment', 'service_role', 'select * from public.app_environment', '42501');
select t.err('service_role cannot INSERT into app_environment', 'service_role', $q$insert into public.app_environment(id, name) values (2, 'development')$q$, '42501');
select t.err('service_role cannot UPDATE app_environment (flip to development)', 'service_role', $q$update public.app_environment set name = 'development'$q$, '42501');
select t.err('service_role cannot DELETE from app_environment', 'service_role', 'delete from public.app_environment', '42501');
select t.err('service_role cannot TRUNCATE app_environment', 'service_role', 'truncate public.app_environment', '42501');
select t.err('anon cannot UPDATE app_environment', 'anon', $q$update public.app_environment set name = 'development'$q$, '42501');
select t.err('authenticated cannot DELETE from app_environment', 'authenticated', 'delete from public.app_environment', '42501');
select t.ok('service_role can still write ordinary tables', 'service_role', $q$update public.cuisines set name = 'Nordic' where slug = 'nordic'$q$);
do $$ declare n int; begin
  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
   where s.nspname = 'public' and c.relname = 'app_environment' and a.grantee <> c.relowner;
  insert into t.results(label, ok, detail) values ('app_environment ACL has no grantee other than its owner', n = 0, n||' extra grantee entries'); end $$;
-- The owner keeps full access, so the marker can still be set manually on the development project.
-- Simulated with a non-superuser owner, which is the situation on Supabase (postgres is not a superuser).
do $$ declare r text; before_name text; after_name text; begin
  if not exists (select 1 from pg_roles where rolname = 'sim_owner') then create role sim_owner nologin; end if;
  alter table public.app_environment owner to sim_owner;
  select name into before_name from public.app_environment where id = 1;
  r := t.run_as('sim_owner', $q$update public.app_environment set name = 'development' where id = 1$q$);
  select name into after_name from public.app_environment where id = 1;
  insert into t.results(label, ok, detail) values ('non-superuser owner can set the marker to development', r = 'ok' and after_name = 'development', r||' ('||before_name||' -> '||after_name||')');
  r := t.run_as('sim_owner', $q$update public.app_environment set name = 'production' where id = 1$q$);
  insert into t.results(label, ok, detail) values ('non-superuser owner can set the marker back to production', r = 'ok', r);
  update public.app_environment set name = 'development';
  alter table public.app_environment owner to postgres;
  drop role sim_owner;
end $$;
select t.ok('postgres (owner) can update the marker', 'postgres', $q$update public.app_environment set name = 'development'$q$);

-- ---------- helper functions reveal only a boolean, never why ----------
-- Fixtures: a1 published | a2 draft | a3 suspended+archived | a4 demo published | d1 ok | d2 unavailable | d3 archived | d4 under draft | d5 demo
do $$ declare r text; x record; begin foreach r in array array['anon','authenticated'] loop
  for x in select * from (values
    ('published restaurant',      'restaurant', '00000000-0000-0000-0000-0000000000a1', true),
    ('draft restaurant',          'restaurant', '00000000-0000-0000-0000-0000000000a2', false),
    ('suspended+archived restaurant','restaurant','00000000-0000-0000-0000-0000000000a3', false),
    ('nonexistent restaurant',    'restaurant', '00000000-0000-0000-0000-00000000ffff', false),
    ('available dish',            'dish',       '00000000-0000-0000-0000-0000000000d1', true),
    ('unavailable dish',          'dish',       '00000000-0000-0000-0000-0000000000d2', true),
    ('archived dish',             'dish',       '00000000-0000-0000-0000-0000000000d3', false),
    ('dish of draft restaurant',  'dish',       '00000000-0000-0000-0000-0000000000d4', false),
    ('nonexistent dish',          'dish',       '00000000-0000-0000-0000-00000000ffff', false)) v(label, kind, id, expected)
  loop
    perform t.count(r||': '||x.kind||'_is_public('||x.label||') = '||x.expected, r,
      format('select 1 where private.%s_is_public(%L::uuid) is not distinct from %L::boolean', x.kind, x.id, x.expected), 1);
  end loop;
  -- identical, error-free answers for hidden-but-existing and nonexistent ids (no oracle)
  perform t.ok(r||': helpers never raise (null, nonexistent, hidden ids)', r,
    $q$select private.restaurant_is_public(null), private.restaurant_is_public('00000000-0000-0000-0000-00000000ffff'),
              private.restaurant_is_public('00000000-0000-0000-0000-0000000000a2'), private.dish_is_public(null),
              private.dish_is_public('00000000-0000-0000-0000-0000000000d3')$q$);
  perform t.count(r||': draft and nonexistent restaurant are indistinguishable', r,
    $q$select 1 where private.restaurant_is_public('00000000-0000-0000-0000-0000000000a2') is not distinct from private.restaurant_is_public('00000000-0000-0000-0000-00000000ffff')$q$, 1);
  perform t.count(r||': archived dish and nonexistent dish are indistinguishable', r,
    $q$select 1 where private.dish_is_public('00000000-0000-0000-0000-0000000000d3') is not distinct from private.dish_is_public('00000000-0000-0000-0000-00000000ffff')$q$, 1);
  -- the only way to read hidden data remains the (denied) base tables
  perform t.err(r||': hidden restaurant cannot be probed through the base table column grant', r, $q$select archived_at from public.restaurants where id='00000000-0000-0000-0000-0000000000a3'$q$, '42501');
  perform t.count(r||': hidden draft restaurant row not returned by direct id lookup', r, $q$select id from public.restaurants where id='00000000-0000-0000-0000-0000000000a2'$q$, 0);
  perform t.count(r||': archived dish row not returned by direct id lookup', r, $q$select id from public.dishes where id='00000000-0000-0000-0000-0000000000d3'$q$, 0);
end loop; end $$;
do $$ declare n int; begin
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'private' and p.proname in ('restaurant_is_public','dish_is_public')
     and p.prorettype = 'boolean'::regtype and not p.proretset and p.pronargs = 1 and p.proargtypes[0] = 'uuid'::regtype
     and p.provolatile = 's' and p.prosecdef and p.proconfig @> array['search_path=""'] and p.prokind = 'f';
  insert into t.results(label, ok, detail) values ('helpers: exactly (uuid) -> boolean, not set-returning, stable, definer, search_path pinned', n = 2, n||' of 2'); end $$;

-- ---------- a new private function is caught until PUBLIC EXECUTE is revoked ----------
create function t.unexpected_private_exec() returns int language sql as $$
  select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  left join pg_roles r on r.oid = a.grantee
  where n.nspname = 'private' and a.privilege_type = 'EXECUTE'
    and (a.grantee = 0 or r.rolname in ('anon','authenticated'))
    and p.proname not in ('restaurant_is_public','dish_is_public') $$;
create function private.t_future_fn() returns int language sql set search_path = '' as 'select 1';
do $$ declare before_n int; mid_n int; after_n int; can_call boolean; begin
  before_n := t.unexpected_private_exec();
  select has_function_privilege('anon', 'private.t_future_fn()', 'execute') into can_call;
  revoke all on all functions in schema private from public, anon, authenticated;
  grant execute on function private.restaurant_is_public(uuid), private.dish_is_public(uuid) to anon, authenticated;
  after_n := t.unexpected_private_exec();
  insert into t.results(label, ok, detail) values
    ('default ACL gives a NEW private function PUBLIC execute (so the revoke is mandatory)', before_n >= 1 and can_call, 'before='||before_n||' anon_can_execute='||can_call),
    ('audit predicate sees the new function, and the standard revoke clears it', after_n = 0, 'after='||after_n),
    ('after the revoke anon cannot execute the new function', not has_function_privilege('anon', 'private.t_future_fn()', 'execute'), ''); end $$;
drop function private.t_future_fn();

-- ---------- guard triggers ----------
do $$ declare n int; begin
  select count(*) into n from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'O';
  insert into t.results(label, ok, detail) values ('19 guard triggers exist and are enabled', n = 19, n||' found'); end $$;
do $$ declare a timestamptz; b timestamptz; begin
  select updated_at into a from public.restaurants where slug='r1'; perform pg_sleep(0.05);
  update public.restaurants set tagline='again' where slug='r1';
  select updated_at into b from public.restaurants where slug='r1';
  insert into t.results(label, ok, detail) values ('updated_at advances on update', b > a, a||' -> '||b); end $$;

select case when ok then 'PASS' else 'FAIL' end as r, label, case when ok then '' else detail end as detail from t.results order by n;
select 'TOTAL ' || count(*) || ', PASS ' || count(*) filter (where ok) || ', FAIL ' || count(*) filter (where not ok) from t.results;
