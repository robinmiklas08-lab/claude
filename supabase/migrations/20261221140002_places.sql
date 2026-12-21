-- Step 2 / 0002: restaurants, restaurant_hours and dishes, with demo-consistency triggers, policy helpers, RLS and grants.
-- Applied with the Supabase CLI (db push), which supplies the transaction: no explicit BEGIN/COMMIT here.

-- Preflight: SECURITY DEFINER functions take their privileges from the role that creates them.
-- Abort unless the trusted owner role is running this migration.
do $$ begin
  if current_user <> 'postgres' then
    raise exception 'Run this migration as role postgres (current_user = %)', current_user;
  end if;
end $$;

-- Demo consistency: a restaurant's is_demo must equal its city's is_demo (no mixing in either direction).
create function private.check_restaurant_city_demo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare city_is_demo boolean;
begin
  select c.is_demo into city_is_demo from public.cities c where c.id = new.city_id;
  if new.is_demo is distinct from city_is_demo then
    raise exception 'Restaurant is_demo must match its city' using errcode = '23514';
  end if;
  return new;
end $$;

-- Demo consistency: a dish must match its restaurant's is_demo.
create function private.check_dish_demo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare parent_is_demo boolean;
begin
  select r.is_demo into parent_is_demo from public.restaurants r where r.id = new.restaurant_id;
  if parent_is_demo is distinct from new.is_demo then
    raise exception 'Dish is_demo must match its restaurant' using errcode = '23514';
  end if;
  return new;
end $$;

-- Children can never move to another restaurant.
create function private.forbid_restaurant_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.restaurant_id is distinct from old.restaurant_id then
    raise exception '%.restaurant_id cannot be changed', tg_table_name using errcode = '23514';
  end if;
  return new;
end $$;

-- restaurants
create table public.restaurants (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique check (slug ~ '^[a-z0-9-]+$'),
  legacy_key          text unique,
  name                text not null check (char_length(name) between 1 and 120),
  tagline             text check (char_length(tagline) <= 160),
  description         text check (char_length(description) <= 2000),
  cuisine_id          uuid references public.cuisines (id),
  city_id             uuid not null references public.cities (id),
  default_locale      text not null default 'et' check (default_locale ~ '^[a-z]{2}$'),
  address_line        text,
  postal_code         text,
  lat                 numeric(9,6) check (lat between -90 and 90),
  lng                 numeric(9,6) check (lng between -180 and 180),
  timezone            text not null,
  price_level         smallint check (price_level between 1 and 4),
  currency            char(3) not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  tags                text[] not null default '{}' check (cardinality(tags) <= 20),
  contact_email       text check (char_length(contact_email) <= 254),
  contact_phone       text check (char_length(contact_phone) <= 40),
  website_url         text check (website_url ~* '^https?://([A-Za-z0-9\u00a1-\uffff]([A-Za-z0-9\u00a1-\uffff-]{0,61}[A-Za-z0-9\u00a1-\uffff])?\.)+([A-Za-z\u00a1-\uffff]{2,63}|xn--[A-Za-z0-9-]{1,59})(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?([/?#][^[:space:][:cntrl:]]*)?$' and char_length(website_url) <= 2048),
  status              public.restaurant_status not null default 'draft',
  published_at        timestamptz,
  suspended_at        timestamptz,
  archived_at         timestamptz,
  published_by        uuid,  -- FK to profiles added in migration 0004
  rating_avg          numeric(3,2) check (rating_avg between 1 and 5),
  review_count        int not null default 0 check (review_count >= 0),
  follower_count      int not null default 0 check (follower_count >= 0),
  rating_seed         numeric(3,2) check (rating_seed between 0 and 5),
  review_count_seed   int check (review_count_seed >= 0),
  follower_count_seed int check (follower_count_seed >= 0),
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint restaurants_coords_both check ((lat is null) = (lng is null)),
  constraint restaurants_demo_only_seed check (
    is_demo or (rating_seed is null and review_count_seed is null and follower_count_seed is null)),
  constraint restaurants_demo_only_legacy check (legacy_key is null or is_demo),
  constraint restaurants_rating_matches_count check ((review_count = 0) = (rating_avg is null)),
  constraint restaurants_published_complete check (
    status <> 'published' or (published_at is not null and lat is not null and lng is not null and address_line is not null)),
  constraint restaurants_published_not_archived check (status <> 'published' or archived_at is null)
);
create index restaurants_city_status_idx   on public.restaurants (city_id, status) where archived_at is null;
create index restaurants_cuisine_city_idx  on public.restaurants (cuisine_id, city_id);
create index restaurants_city_price_idx    on public.restaurants (city_id, price_level);
create index restaurants_lat_lng_idx       on public.restaurants (lat, lng);
create index restaurants_tags_idx          on public.restaurants using gin (tags);

create trigger restaurants_set_updated_at before update on public.restaurants
  for each row execute function private.set_updated_at();
create trigger restaurants_validate_timezone before insert or update of timezone on public.restaurants
  for each row execute function private.validate_timezone();
create trigger restaurants_assert_demo before insert or update of is_demo on public.restaurants
  for each row execute function private.assert_demo_allowed();
create trigger restaurants_forbid_demo_flip before update on public.restaurants
  for each row execute function private.forbid_demo_flag_change();
create trigger restaurants_city_demo before insert or update of city_id on public.restaurants
  for each row execute function private.check_restaurant_city_demo();

-- restaurant_hours
create table public.restaurant_hours (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6),
  opens         time,
  closes        time,
  is_closed     boolean not null default false,
  primary key (restaurant_id, weekday),
  constraint restaurant_hours_valid check (
    (is_closed and opens is null and closes is null)
    or (not is_closed and opens is not null and closes is not null and opens < closes))
);

-- dishes
create table public.dishes (
  id                uuid primary key default gen_random_uuid(),
  restaurant_id     uuid not null references public.restaurants (id) on delete restrict,
  slug              text not null unique check (slug ~ '^[a-z0-9-]+$'),
  legacy_key        text unique,
  name              text not null check (char_length(name) between 1 and 120),
  description       text check (char_length(description) <= 1000),
  menu_category     public.dish_category not null,
  price             numeric(10,2) not null check (price >= 0),
  currency          char(3) not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  default_locale    text not null default 'et' check (default_locale ~ '^[a-z]{2}$'),
  tags              text[] not null default '{}' check (cardinality(tags) <= 20),
  is_available      boolean not null default true,
  position          smallint not null default 0 check (position >= 0),
  review_count      int not null default 0 check (review_count >= 0),
  rating_avg        numeric(3,2) check (rating_avg between 1 and 5),
  rating_seed       numeric(3,2) check (rating_seed between 0 and 5),
  review_count_seed int check (review_count_seed >= 0),
  is_demo           boolean not null default false,
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint dishes_id_restaurant_key unique (id, restaurant_id),
  constraint dishes_demo_only_seed check (is_demo or (rating_seed is null and review_count_seed is null)),
  constraint dishes_demo_only_legacy check (legacy_key is null or is_demo),
  constraint dishes_rating_matches_count check ((review_count = 0) = (rating_avg is null))
);
create index dishes_restaurant_category_idx on public.dishes (restaurant_id, menu_category, position);
create index dishes_restaurant_price_idx    on public.dishes (restaurant_id, price);
create index dishes_tags_idx                on public.dishes using gin (tags);

create trigger dishes_set_updated_at before update on public.dishes
  for each row execute function private.set_updated_at();
create trigger dishes_assert_demo before insert or update of is_demo on public.dishes
  for each row execute function private.assert_demo_allowed();
create trigger dishes_forbid_demo_flip before update on public.dishes
  for each row execute function private.forbid_demo_flag_change();
create trigger dishes_forbid_restaurant_change before update on public.dishes
  for each row execute function private.forbid_restaurant_change();
create trigger dishes_demo_consistency before insert on public.dishes
  for each row execute function private.check_dish_demo();

-- Policy helpers. Created after the tables because SQL function bodies are validated at creation.
-- SECURITY DEFINER so policies on child tables can test the parent without granting API roles
-- any parent column beyond the public list. They apply the public-visibility rule explicitly
-- (the function owner is the table owner and is not subject to RLS).
create function private.restaurant_is_public(p_restaurant_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.restaurants r
    where r.id = p_restaurant_id and r.status = 'published' and r.archived_at is null)
$$;

create function private.dish_is_public(p_dish_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.dishes d
    join public.restaurants r on r.id = d.restaurant_id
    where d.id = p_dish_id and d.archived_at is null
      and r.status = 'published' and r.archived_at is null)
$$;

-- RLS, grants, policies
alter table public.restaurants      enable row level security;
alter table public.restaurant_hours enable row level security;
alter table public.dishes           enable row level security;
revoke all on public.restaurants, public.restaurant_hours, public.dishes from anon, authenticated;

grant select (id, slug, legacy_key, name, tagline, description, cuisine_id, city_id, default_locale,
  address_line, postal_code, lat, lng, timezone, price_level, currency, tags,
  contact_email, contact_phone, website_url, status, published_at,
  rating_avg, review_count, follower_count, rating_seed, review_count_seed, follower_count_seed,
  is_demo, created_at, updated_at)
  on public.restaurants to anon, authenticated;
grant select on public.restaurant_hours to anon, authenticated;
grant select (id, restaurant_id, slug, legacy_key, name, description, menu_category, price, currency,
  default_locale, tags, is_available, position, review_count, rating_avg, rating_seed,
  review_count_seed, is_demo, created_at, updated_at)
  on public.dishes to anon, authenticated;

create policy restaurants_public_read on public.restaurants for select to anon, authenticated
  using (status = 'published' and archived_at is null);
create policy restaurant_hours_public_read on public.restaurant_hours for select to anon, authenticated
  using (private.restaurant_is_public(restaurant_id));
-- Unavailable dishes stay visible (is_available is presentation state). Archived dishes are hidden.
create policy dishes_public_read on public.dishes for select to anon, authenticated
  using (archived_at is null and private.restaurant_is_public(restaurant_id));

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.restaurant_is_public(uuid), private.dish_is_public(uuid) to anon, authenticated;

do $$
declare missing text;
begin
  select string_agg(c.relname, ', ') into missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;
  if missing is not null then raise exception 'RLS missing on: %', missing; end if;
end $$;
