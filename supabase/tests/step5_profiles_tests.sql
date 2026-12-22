-- Step 5B-2A tests for public.profiles. Run as superuser on a scratch database with migrations 0001-0004 and
-- bootstrap_auth_like.sql. One row in t.results per assertion. Each statement runs with a role and session claims,
-- the way the Data API runs it.
create schema t;
create table t.results(n serial, label text, ok boolean, detail text);

-- p_who: 'anon', 'service', 'admin' (the Auth server), 'postgres', a user letter, or a letter with '!' (an anonymous sign-in)
create function t.uid(p_who text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || lpad(to_hex(ascii(left(p_who, 1))), 2, '0'))::uuid $$;
create function t.run(p_who text, p_stmt text) returns text language plpgsql as $$
declare v_role text; v_claims jsonb; v_rows bigint; v_result text;
begin
  v_role := case p_who when 'anon' then 'anon' when 'service' then 'service_role' when 'admin' then 'supabase_auth_admin'
                       when 'postgres' then 'postgres' else 'authenticated' end;
  v_claims := case when v_role = 'authenticated' and p_who <> 'nosub' then jsonb_build_object('sub', t.uid(p_who), 'role', v_role, 'is_anonymous', p_who like '%!')
                   else jsonb_build_object('role', v_role) end;
  perform set_config('request.jwt.claims', v_claims::text, true);
  execute format('set local role %I', v_role);
  begin
    execute p_stmt; get diagnostics v_rows = row_count; v_result := 'rows ' || v_rows;
  exception when others then v_result := 'ERR ' || sqlstate || ' ' || sqlerrm; end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_result;
end $$;
-- p_want: 'rows N', or 'ERR <sqlstate>' with an optional piece of the message
create function t.want(p_label text, p_who text, p_stmt text, p_want text, p_message text default '') returns void language plpgsql as $$
declare r text := t.run(p_who, p_stmt);
begin
  insert into t.results(label, ok, detail)
  values (p_label, case when p_want like 'rows %' then r = p_want else r like p_want || ' %' and position(p_message in r) > 0 end, r);
end $$;
create function t.is(p_label text, p_got text, p_want text) returns void language sql as $$
  insert into t.results(label, ok, detail) values (p_label, p_got is not distinct from p_want, 'got ' || coalesce(p_got, 'null') || ', expected ' || coalesce(p_want, 'null')) $$;
create function t.new(p_handle text, p_name text default 'Name', p_bio text default null) returns text language sql immutable as $$
  select format('insert into public.profiles(handle, display_name, bio) values (%L, %L, %L)', p_handle, p_name, p_bio) $$;

insert into auth.users(id, email) select t.uid(x), x || '@example.test' from unnest(array['a','b','c','d','e','g']) x;
insert into public.cities(id, slug, name, country_code, lat, lng, timezone) values
 ('00000000-0000-4000-8000-00000000c001', 'c1', 'City 1', 'EE', 58, 24, 'Europe/Tallinn');

-- ---------- creation at the first sign-in ----------
select t.is('a new account has no profile by itself', (select count(*)::text from public.profiles), '0');
select t.want('A creates a profile', 'a', t.new('Anna.K', '  Anna K  ', '   '), 'rows 1');
select t.is('the owner comes from the session', (select auth_user_id::text from public.profiles where handle = 'anna.k'), t.uid('a')::text);
select t.is('the public id is not the auth id', (select (id <> auth_user_id)::text from public.profiles where handle = 'anna.k'), 'true');
select t.is('handle and name are normalised, a blank bio becomes null',
  (select handle || '|' || display_name || '|' || coalesce(bio, 'null') from public.profiles where auth_user_id = t.uid('a')), 'anna.k|Anna K|null');
select t.want('A cannot create a second profile', 'a', t.new('anna2'), 'ERR 23505', 'profiles_auth_user_id_key');
select t.want('B creates a profile and gets it back', 'b',
  t.new('ben_1', 'Ben') || ' returning id, handle, display_name, bio, city_id, hue, locale, created_at, updated_at', 'rows 1');

-- ---------- the owner cannot be chosen or changed ----------
select t.want('C cannot create a profile for D', 'c', format('insert into public.profiles(auth_user_id, handle, display_name) values (%L, ''cara'', ''C'')', t.uid('d')), 'ERR 42501', 'permission denied');
select t.want('C cannot even name their own auth id', 'c', format('insert into public.profiles(auth_user_id, handle, display_name) values (%L, ''cara'', ''C'')', t.uid('c')), 'ERR 42501', 'permission denied');
select t.want('a session without a user id creates nothing', 'nosub', t.new('nobody1'), 'ERR 42501', 'row-level security');
select t.want('A cannot give the profile to C', 'a', format('update public.profiles set auth_user_id = %L', t.uid('c')), 'ERR 42501', 'permission denied');
select t.want('A cannot change the public id', 'a', 'update public.profiles set id = gen_random_uuid()', 'ERR 42501', 'permission denied');
select t.want('not even the table owner can change auth_user_id', 'postgres', format('update public.profiles set auth_user_id = %L where handle = ''anna.k''', t.uid('c')), 'ERR 23514', 'cannot be changed');
select t.want('not even the table owner can change id', 'postgres', 'update public.profiles set id = gen_random_uuid() where handle = ''anna.k''', 'ERR 23514', 'cannot be changed');
select t.want('C cannot set the timestamps', 'c', 'insert into public.profiles(handle, display_name, created_at) values (''cara'', ''C'', now())', 'ERR 42501', 'permission denied');
select t.want('A cannot change updated_at', 'a', 'update public.profiles set updated_at = now()', 'ERR 42501', 'permission denied');
select t.want('the handle is locked', 'a', 'update public.profiles set handle = ''anna.new''', 'ERR 42501', 'permission denied');
-- an upsert is no way round the rules
select t.want('an upsert cannot take over B''s handle', 'c', t.new('ben_1') || ' on conflict (handle) do update set display_name = ''taken''', 'ERR 42501');
select t.is('B is unchanged after it', (select display_name from public.profiles where handle = 'ben_1'), 'Ben');

-- ---------- each user sees and changes only their own ----------
select t.want('A sees exactly one profile', 'a', 'select id, handle from public.profiles', 'rows 1');
select t.want('A does not find B by handle', 'a', 'select id from public.profiles where handle = ''ben_1''', 'rows 0');
select t.want('A cannot read auth_user_id', 'a', 'select auth_user_id from public.profiles', 'ERR 42501');
select t.want('A cannot select *', 'a', 'select * from public.profiles', 'ERR 42501');
select t.want('C without a profile sees nothing', 'c', 'select id from public.profiles', 'rows 0');
select t.want('a session without a user id sees nothing', 'nosub', 'select id from public.profiles', 'rows 0');
select t.want('A changes the allowed fields', 'a', 'update public.profiles set display_name = '' Anna '', bio = E''Line 1\nLine 2'', hue = 200, locale = ''en'', city_id = ''00000000-0000-4000-8000-00000000c001'' where handle = ''anna.k''', 'rows 1');
select t.is('the change is stored, trimmed', (select display_name || '|' || hue || '|' || locale || '|' || (city_id is not null) from public.profiles where handle = 'anna.k'), 'Anna|200|en|true');
select t.want('A changing "everyone" changes only A', 'a', 'update public.profiles set hue = 201', 'rows 1');
select t.want('A cannot change B', 'a', 'update public.profiles set display_name = ''x'' where handle = ''ben_1''', 'rows 0');
select t.is('B is unchanged', (select display_name || hue from public.profiles where handle = 'ben_1'), 'Ben30');
select t.want('A cannot delete a profile', 'a', 'delete from public.profiles', 'ERR 42501');
select t.want('A cannot truncate', 'a', 'truncate public.profiles', 'ERR 42501');
alter table public.profiles disable trigger profiles_set_updated_at;
update public.profiles set updated_at = '2000-01-01' where handle = 'anna.k';
alter table public.profiles enable trigger profiles_set_updated_at;
select t.want('A changes something', 'a', 'update public.profiles set hue = 202', 'rows 1');
select t.is('updated_at follows the change', (select (updated_at > '2000-01-02')::text from public.profiles where handle = 'anna.k'), 'true');

-- ---------- guests, anonymous sign-ins, service role ----------
select t.want('guest cannot read', 'anon', 'select id from public.profiles', 'ERR 42501');
select t.want('guest cannot count', 'anon', 'select count(*) from public.profiles', 'ERR 42501');
select t.want('guest cannot create', 'anon', t.new('guesty'), 'ERR 42501');
select t.want('guest cannot change', 'anon', 'update public.profiles set display_name = ''x''', 'ERR 42501');
select t.want('guest cannot delete', 'anon', 'delete from public.profiles', 'ERR 42501');
select t.want('an anonymous sign-in cannot create', 'c!', t.new('cara'), 'ERR 42501', 'row-level security');
select t.want('an anonymous sign-in cannot read, even its own', 'a!', 'select id from public.profiles', 'rows 0');
select t.want('an anonymous sign-in cannot change, even its own', 'a!', 'update public.profiles set hue = 1', 'rows 0');
select t.want('service_role cannot read', 'service', 'select id from public.profiles', 'ERR 42501');
select t.want('service_role cannot change', 'service', 'update public.profiles set hue = 1', 'ERR 42501');
select t.want('the trigger functions cannot be called', 'a', 'select private.normalize_profile()', 'ERR 42501');

-- ---------- handle ----------
select t.want('the same handle in other letters is taken', 'c', t.new(' ANNA.K '), 'ERR 23505', 'profiles_handle_key');
select t.want('refused format: ' || quote_literal(h), 'c', t.new(h), 'ERR 23514', 'profiles_handle_format')
from unnest(array['', 'ab', repeat('a', 31), 'a b c', 'a-b-c', '.abc', 'abc_', 'a..b', 'a._b', 'õun', E'abc\n', E'abc\nabc', 'a@b.c', '<b>x', U&'\212Aarl', U&'ad\0430m']) h;
select t.want('refused as reserved: ' || h, 'c', t.new(h), 'ERR 23514', 'profiles_handle_not_reserved')
from unnest(array['resto', 'RESTO', 'r.e.s.t.o', 'resto_official', 'admin', 'Ad.Min', 'a_d_m_i_n', 'support', 'tugi', 'profile', 'null', 'me.mber']) h;
select t.want('the table owner cannot set a reserved handle either', 'postgres', 'update public.profiles set handle = ''Admin'' where handle = ''ben_1''', 'ERR 23514', 'profiles_handle_not_reserved');
select t.want('a word that only contains a reserved one is fine', 'c', t.new('restoranifann'), 'rows 1');
select t.want('30 characters are fine', 'd', t.new(repeat('d', 30)), 'rows 1');
select t.want('no handle', 'e', 'insert into public.profiles(display_name) values (''E'')', 'ERR 23502', 'handle');

-- ---------- other fields ----------
select t.want('refused name: ' || quote_literal(left(v, 12)), 'e', t.new('eve', v), 'ERR 23514', 'profiles_display_name_valid')
from unnest(array['', '   ', repeat('x', 51), E'a\nb', E'a\tb', U&'\00A0', U&'\3164', U&'\200B\200B', U&'a\202Eb', U&'a\200Bb']) v;
select t.want('refused bio: ' || quote_literal(left(v, 12)), 'e', t.new('eve', 'Eve', v), 'ERR 23514', 'profiles_bio_valid')
from unnest(array[repeat('x', 301), U&'a\202Eb', E'a\x01b']) v;
select t.want('no name', 'e', 'insert into public.profiles(handle) values (''eve'')', 'ERR 23502', 'display_name');
select t.want('refused hue', 'a', 'update public.profiles set hue = 361', 'ERR 23514');
select t.want('refused locale', 'a', 'update public.profiles set locale = ''xx''', 'ERR 23514');
select t.want('unknown city', 'a', 'update public.profiles set city_id = gen_random_uuid()', 'ERR 23503');
select t.want('Estonian letters, emoji and a 300-character bio are fine', 'e', t.new('eve', 'Õie-Ülle 👩‍🍳', repeat('ä', 300)), 'rows 1');

-- ---------- deletion ----------
delete from public.cities where slug = 'c1';
select t.is('deleting a city keeps the profile', (select count(*) || '|' || (min(city_id::text) is null) from public.profiles where handle = 'anna.k'), '1|true');
select t.is('the Auth server has no direct access to profiles', split_part(t.run('admin', 'select id from public.profiles'), ' ', 2), '42501');
select t.want('the Auth server deletes account B', 'admin', format('delete from auth.users where id = %L', t.uid('b')), 'rows 1');
select t.is('B''s profile is gone with it', (select count(*)::text from public.profiles where auth_user_id = t.uid('b')), '0');
select t.is('the other profiles stay', (select count(*)::text from public.profiles), '4');
select t.want('a session that outlived its account creates nothing', 'b', t.new('ben_1'), 'ERR 23503', 'profiles_auth_user_id_fkey');
select t.want('a freed handle can be used again', 'g', t.new('ben_1'), 'rows 1');
