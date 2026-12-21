-- RESTO Step 3: removal of the DEVELOPMENT-ONLY demo data created by step3_demo_seed.sql.
--
-- Deletes ONLY the fixed Step 3 records (by fixed UUID, with slug and legacy_key verified): 1 city, 6 restaurants,
-- their opening hours and 24 dishes. Nothing else is deleted. Cuisines are shared reference data and are kept.
-- Not a migration. Run by hand on the Development project only, as role postgres. One DO statement: atomic.
--
-- Safety, in order, all before the first DELETE:
--   G1/G2/G3 as in the seed (role postgres; app_environment exactly one row = development; triggers active).
--   I1 every existing row matching a Step 3 id, slug or legacy_key must match ALL of them, otherwise abort.
--   I2 unexpected dishes, any media, or other restaurants under Step 3 records abort the removal.
--   C  every foreign key that points at cities, restaurants or dishes is inspected: any row in ANY other table that
--      would be removed or blocked by the deletes aborts the removal (so no cascade can touch foreign data).
-- After the deletes the number of removed rows must equal the number found beforehand, or everything rolls back.
-- Running it again is harmless.

do $remove$
declare
  v_data    jsonb := $json${
  "city": {"id": "3c17a000-0000-4000-8000-000000000001", "slug": "parnu-demo"},
  "restaurants": [
    {"id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber", "legacy_key": "step3:demo-tide-and-timber"},
    {"id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery", "legacy_key": "step3:demo-dune-bakery"},
    {"id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen", "legacy_key": "step3:demo-rye-street-kitchen"},
    {"id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern", "legacy_key": "step3:demo-paper-lantern"},
    {"id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works", "legacy_key": "step3:demo-harbour-pizza-works"},
    {"id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier", "legacy_key": "step3:demo-green-pier"}
  ],
  "dishes": [
    {"id": "3c17a000-0000-4000-8000-000000000201", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-smoked-herring-on-rye", "legacy_key": "step3:demo-tide-and-timber-smoked-herring-on-rye"},
    {"id": "3c17a000-0000-4000-8000-000000000202", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-pikeperch-with-brown-butter", "legacy_key": "step3:demo-tide-and-timber-pikeperch-with-brown-butter"},
    {"id": "3c17a000-0000-4000-8000-000000000203", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-sea-buckthorn-panna-cotta", "legacy_key": "step3:demo-tide-and-timber-sea-buckthorn-panna-cotta"},
    {"id": "3c17a000-0000-4000-8000-000000000204", "restaurant_id": "3c17a000-0000-4000-8000-000000000101", "slug": "demo-tide-and-timber-tide-platter-for-two", "legacy_key": "step3:demo-tide-and-timber-tide-platter-for-two"},
    {"id": "3c17a000-0000-4000-8000-000000000205", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-sourdough-toast-and-jam", "legacy_key": "step3:demo-dune-bakery-sourdough-toast-and-jam"},
    {"id": "3c17a000-0000-4000-8000-000000000206", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-ham-and-cheese-croissant", "legacy_key": "step3:demo-dune-bakery-ham-and-cheese-croissant"},
    {"id": "3c17a000-0000-4000-8000-000000000207", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-cinnamon-rye-knot", "legacy_key": "step3:demo-dune-bakery-cinnamon-rye-knot"},
    {"id": "3c17a000-0000-4000-8000-000000000208", "restaurant_id": "3c17a000-0000-4000-8000-000000000102", "slug": "demo-dune-bakery-flat-white", "legacy_key": "step3:demo-dune-bakery-flat-white"},
    {"id": "3c17a000-0000-4000-8000-000000000209", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-beetroot-soup", "legacy_key": "step3:demo-rye-street-kitchen-beetroot-soup"},
    {"id": "3c17a000-0000-4000-8000-000000000210", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-pork-with-sauerkraut-and-barley", "legacy_key": "step3:demo-rye-street-kitchen-pork-with-sauerkraut-and-barley"},
    {"id": "3c17a000-0000-4000-8000-000000000211", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-kama-mousse", "legacy_key": "step3:demo-rye-street-kitchen-kama-mousse"},
    {"id": "3c17a000-0000-4000-8000-000000000212", "restaurant_id": "3c17a000-0000-4000-8000-000000000103", "slug": "demo-rye-street-kitchen-rye-kvass-lemonade", "legacy_key": "step3:demo-rye-street-kitchen-rye-kvass-lemonade"},
    {"id": "3c17a000-0000-4000-8000-000000000213", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-edamame", "legacy_key": "step3:demo-paper-lantern-edamame"},
    {"id": "3c17a000-0000-4000-8000-000000000214", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-chicken-katsu-curry", "legacy_key": "step3:demo-paper-lantern-chicken-katsu-curry"},
    {"id": "3c17a000-0000-4000-8000-000000000215", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-salmon-nigiri-set", "legacy_key": "step3:demo-paper-lantern-salmon-nigiri-set"},
    {"id": "3c17a000-0000-4000-8000-000000000216", "restaurant_id": "3c17a000-0000-4000-8000-000000000104", "slug": "demo-paper-lantern-matcha-ice-cream", "legacy_key": "step3:demo-paper-lantern-matcha-ice-cream"},
    {"id": "3c17a000-0000-4000-8000-000000000217", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-garlic-focaccia", "legacy_key": "step3:demo-harbour-pizza-works-garlic-focaccia"},
    {"id": "3c17a000-0000-4000-8000-000000000218", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-margherita", "legacy_key": "step3:demo-harbour-pizza-works-margherita"},
    {"id": "3c17a000-0000-4000-8000-000000000219", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-smoked-ham-and-mushroom-pizza", "legacy_key": "step3:demo-harbour-pizza-works-smoked-ham-and-mushroom-pizza"},
    {"id": "3c17a000-0000-4000-8000-000000000220", "restaurant_id": "3c17a000-0000-4000-8000-000000000105", "slug": "demo-harbour-pizza-works-lemon-sorbet", "legacy_key": "step3:demo-harbour-pizza-works-lemon-sorbet"},
    {"id": "3c17a000-0000-4000-8000-000000000221", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-roasted-carrot-hummus", "legacy_key": "step3:demo-green-pier-roasted-carrot-hummus"},
    {"id": "3c17a000-0000-4000-8000-000000000222", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-lentil-and-mushroom-burger", "legacy_key": "step3:demo-green-pier-lentil-and-mushroom-burger"},
    {"id": "3c17a000-0000-4000-8000-000000000223", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-chia-berry-pudding", "legacy_key": "step3:demo-green-pier-chia-berry-pudding"},
    {"id": "3c17a000-0000-4000-8000-000000000224", "restaurant_id": "3c17a000-0000-4000-8000-000000000106", "slug": "demo-green-pier-cold-pressed-apple-juice", "legacy_key": "step3:demo-green-pier-cold-pressed-apple-juice"}
  ]
}$json$::jsonb;
  c_id      uuid  := (v_data #>> '{city,id}')::uuid;
  c_slug    text  := v_data #>> '{city,slug}';
  r_ids     uuid[];
  dish_ids  uuid[];
  env_rows  int;
  env_name  text;
  problem   text;
  n         int;
  fk        record;
  f_ci int; f_re int; f_ho int; f_di int;
  x_ci int := 0; x_re int := 0; x_ho int := 0; x_di int := 0;
begin
  -- G1. Only the trusted owner role runs this.
  if current_user <> 'postgres' then
    raise exception 'STEP3 ABORT: run as role postgres (current_user = %)', current_user using errcode = '42501';
  end if;

  -- G2. The environment marker must hold exactly one row, and it must say development.
  select count(*), min(e.name) into env_rows, env_name from public.app_environment e;
  if env_rows <> 1 or env_name is distinct from 'development' then
    raise exception 'STEP3 ABORT: app_environment must hold exactly one row with name = development (rows = %, name = %)',
      env_rows, coalesce(env_name, '(none)') using errcode = '23514';
  end if;

  -- G3. The database guard triggers must be active in this session.
  if current_setting('session_replication_role') <> 'origin' then
    raise exception 'STEP3 ABORT: session_replication_role must be origin (triggers would be bypassed), is %',
      current_setting('session_replication_role') using errcode = '55000';
  end if;
  select count(*) into n
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'O'
    and c.relname || '.' || t.tgname in ('cities.cities_assert_demo', 'restaurants.restaurants_assert_demo',
      'restaurants.restaurants_city_demo', 'dishes.dishes_assert_demo', 'dishes.dishes_demo_consistency');
  if n <> 5 then
    raise exception 'STEP3 ABORT: the 5 demo guard triggers are not all present and enabled (found %)', n using errcode = '55000';
  end if;

  -- Keep other sessions from changing these tables between the checks and the writes.
  lock table public.cities, public.cuisines, public.restaurants, public.restaurant_hours, public.dishes, public.restaurant_media
    in share row exclusive mode;

  select array_agg((x ->> 'id')::uuid) into r_ids    from jsonb_array_elements(v_data -> 'restaurants') x;
  select array_agg((x ->> 'id')::uuid) into dish_ids from jsonb_array_elements(v_data -> 'dishes') x;

  -- I1. Identity checks. Every existing row that matches a Step 3 id, slug or legacy_key must match ALL of them
  --     (and be a demo row under the right parent). Anything else is foreign: abort before any write or delete.
  select string_agg(format('city %s (%s)', c.slug, c.id), ', ') into problem
  from public.cities c
  where (c.id = c_id or c.slug = c_slug)
    and not coalesce(c.id = c_id and c.slug = c_slug and c.is_demo and c.country_code = 'EE', false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on cities: %', problem using errcode = '23505';
  end if;

  select string_agg(format('restaurant %s (%s)', r.slug, r.id), ', ') into problem
  from public.restaurants r
  join jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid, slug text, legacy_key text)
    on r.id = x.id or r.slug = x.slug or r.legacy_key = x.legacy_key
  where not coalesce(r.id = x.id and r.slug = x.slug and r.legacy_key is not distinct from x.legacy_key
                     and r.is_demo and r.city_id = c_id, false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on restaurants: %', problem using errcode = '23505';
  end if;

  select string_agg(format('dish %s (%s)', d.slug, d.id), ', ') into problem
  from public.dishes d
  join jsonb_to_recordset(v_data -> 'dishes') as x(id uuid, restaurant_id uuid, slug text, legacy_key text)
    on d.id = x.id or d.slug = x.slug or d.legacy_key = x.legacy_key
  where not coalesce(d.id = x.id and d.slug = x.slug and d.legacy_key is not distinct from x.legacy_key
                     and d.is_demo and d.restaurant_id = x.restaurant_id, false);
  if problem is not null then
    raise exception 'STEP3 ABORT: identity conflict on dishes: %', problem using errcode = '23505';
  end if;

  -- I2. Unexpected children or siblings under Step 3 records.
  select string_agg(format('dish %s (%s)', d.slug, d.id), ', ') into problem
  from public.dishes d where d.restaurant_id = any (r_ids) and d.id <> all (dish_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: unexpected dishes under Step 3 restaurants: %', problem using errcode = '23514';
  end if;

  select string_agg(format('media %s', m.id), ', ') into problem
  from public.restaurant_media m where m.restaurant_id = any (r_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: media rows exist under Step 3 restaurants (Step 3 has none): %', problem using errcode = '23514';
  end if;

  select string_agg(format('restaurant %s (%s)', r.slug, r.id), ', ') into problem
  from public.restaurants r where r.city_id = c_id and r.id <> all (r_ids);
  if problem is not null then
    raise exception 'STEP3 ABORT: unexpected restaurants in the Step 3 city: %', problem using errcode = '23514';
  end if;

  -- C. Dependents in other tables (cascades, restrictions, future tables).
  for fk in
    select c.conrelid as child_oid, c.conrelid::regclass::text as child, c.confrelid as parent_oid, c.confrelid::regclass::text as parent,
           (select string_agg(format('t.%I = p.%I', ca.attname, pa.attname), ' and ')
              from unnest(c.conkey, c.confkey) as k(ck, pk)
              join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = k.ck
              join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = k.pk) as cond
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid in ('public.cities'::regclass, 'public.restaurants'::regclass, 'public.dishes'::regclass)
  loop
    -- Expected and already verified above: the hours of Step 3 restaurants, Step 3 dishes under Step 3 restaurants,
    -- Step 3 restaurants under the Step 3 city.
    continue when fk.child_oid = 'public.restaurant_hours'::regclass;
    continue when fk.child_oid = 'public.dishes'::regclass and fk.parent_oid = 'public.restaurants'::regclass;
    continue when fk.child_oid = 'public.restaurants'::regclass and fk.parent_oid = 'public.cities'::regclass;
    execute format('select count(*) from %s t join %s p on %s where p.id = any ($1)', fk.child, fk.parent, fk.cond)
      into n
      using case fk.parent_oid when 'public.cities'::regclass then array[c_id]
                               when 'public.restaurants'::regclass then r_ids
                               else dish_ids end;
    if n > 0 then
      raise exception 'STEP3 ABORT: % row(s) in % depend on Step 3 records in %; nothing was deleted', n, fk.child, fk.parent
        using errcode = '23503';
    end if;
  end loop;

  -- Counts before deleting (the delete must match them exactly).
  select count(*) into f_ci from public.cities where id = c_id;
  select count(*) into f_re from public.restaurants where id = any (r_ids);
  select count(*) into f_ho from public.restaurant_hours where restaurant_id = any (r_ids);
  select count(*) into f_di from public.dishes where id = any (dish_ids);

  -- Deletes, children first. Each statement names the fixed identity again.
  delete from public.restaurant_hours h
  using jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid)
  where h.restaurant_id = x.id;
  get diagnostics x_ho = row_count;

  delete from public.dishes d
  using jsonb_to_recordset(v_data -> 'dishes') as x(id uuid, restaurant_id uuid, slug text, legacy_key text)
  where d.id = x.id and d.restaurant_id = x.restaurant_id and d.slug = x.slug and d.legacy_key = x.legacy_key and d.is_demo;
  get diagnostics x_di = row_count;

  delete from public.restaurants r
  using jsonb_to_recordset(v_data -> 'restaurants') as x(id uuid, slug text, legacy_key text)
  where r.id = x.id and r.slug = x.slug and r.legacy_key = x.legacy_key and r.city_id = c_id and r.is_demo;
  get diagnostics x_re = row_count;

  delete from public.cities c
  where c.id = c_id and c.slug = c_slug and c.is_demo;
  get diagnostics x_ci = row_count;

  if (x_ci, x_re, x_ho, x_di) is distinct from (f_ci, f_re, f_ho, f_di) then
    raise exception 'STEP3 ABORT: deleted (city %, restaurants %, hours %, dishes %) differs from found (%, %, %, %); rolled back',
      x_ci, x_re, x_ho, x_di, f_ci, f_re, f_ho, f_di;
  end if;
  select count(*) into n from public.restaurants where id = any (r_ids) or city_id = c_id;
  if n <> 0 then raise exception 'STEP3 ABORT: self-check: % Step 3 restaurant row(s) remain', n; end if;

  raise notice 'STEP3 removal OK. Deleted: city %, restaurants %, hours rows %, dishes % (all 0 if already removed). Cuisines kept.',
    x_ci, x_re, x_ho, x_di;
end
$remove$;
