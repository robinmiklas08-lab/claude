/**
 * Explicit column lists for every Supabase read. The app never uses select('*').
 *
 * Every column named here must be readable by the `anon` role. That is enforced offline by
 * tests/unit/schema-contract.spec.ts (against the migrations) and on a real project by
 * supabase/tests/step4_anon_privileges_report.sql.
 *
 * The demo seed columns (rating_seed, review_count_seed, follower_count_seed) are deliberately
 * absent: the app never fetches them, so they cannot leak into the UI as real statistics.
 */

export const CITY_COLUMNS = [
  'slug', 'name', 'country_code', 'lat', 'lng',
  'bounds_north', 'bounds_south', 'bounds_east', 'bounds_west', 'is_demo',
] as const;

export const RESTAURANT_COLUMNS = [
  'id', 'slug', 'name', 'tagline', 'description', 'address_line', 'lat', 'lng', 'timezone',
  'price_level', 'tags', 'rating_avg', 'review_count', 'follower_count', 'is_demo',
] as const;

/** Embedded: restaurants.cuisine_id -> cuisines. */
export const CUISINE_COLUMNS = ['name'] as const;
/** Embedded: restaurants.city_id -> cities. */
export const RESTAURANT_CITY_COLUMNS = ['slug'] as const;
/** Embedded: restaurant_hours.restaurant_id -> restaurants. */
export const HOURS_COLUMNS = ['weekday', 'opens', 'closes', 'is_closed'] as const;

export const DISH_COLUMNS = [
  'id', 'restaurant_id', 'slug', 'name', 'description', 'menu_category', 'price', 'tags',
  'is_available', 'position', 'rating_avg', 'review_count', 'is_demo',
] as const;

export const CITY_SELECT = CITY_COLUMNS.join(',');

/** `city:cities!inner` drops restaurants whose city is not active (RLS hides the city row). */
export const RESTAURANT_SELECT = [
  ...RESTAURANT_COLUMNS,
  `cuisine:cuisines(${CUISINE_COLUMNS.join(',')})`,
  `city:cities!inner(${RESTAURANT_CITY_COLUMNS.join(',')})`,
  `hours:restaurant_hours(${HOURS_COLUMNS.join(',')})`,
].join(',');

export const DISH_SELECT = DISH_COLUMNS.join(',');

/** Every table.column the app reads (for the schema contract test). */
export const COLUMN_USAGE: Readonly<Record<string, readonly string[]>> = {
  cities: [...CITY_COLUMNS, ...RESTAURANT_CITY_COLUMNS],
  cuisines: CUISINE_COLUMNS,
  restaurants: RESTAURANT_COLUMNS,
  restaurant_hours: HOURS_COLUMNS,
  dishes: DISH_COLUMNS,
};
