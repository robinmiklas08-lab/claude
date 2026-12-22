/**
 * Pure mappers from Supabase (PostgREST) rows to the app's domain types.
 *
 * Rows arrive as `unknown` and are validated field by field, so a schema change fails loudly
 * instead of rendering wrong data. Errors name the table and column, never the value.
 *
 * Demo seed values never reach these mappers (the columns are not selected). Real statistics
 * come only from rating_avg / review_count / follower_count: a venue or dish with no real
 * reviews maps to rating 0 and review count 0, the app's existing "unrated" convention.
 */
import type { City, Dish, MenuCategory, OpeningHours, Restaurant } from '@/lib/types';

export class SupabaseMapError extends Error {
  constructor(
    readonly table: string,
    readonly column: string,
    expected: string,
  ) {
    super(`Unexpected data from Supabase: ${table}.${column} is not ${expected}.`);
    this.name = 'SupabaseMapError';
  }
}

export const MENU_CATEGORIES: readonly MenuCategory[] = ['Starters', 'Mains', 'Desserts', 'Drinks', 'Signature'];

/** City box used when a city has no stored bounds: centre +/- this many degrees of latitude. */
export const FALLBACK_BOUNDS_LAT_SPAN = 0.012;

type Reader = ReturnType<typeof reader>;

function reader(table: string, value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SupabaseMapError(table, '(row)', 'an object');
  }
  const row = value as Record<string, unknown>;
  const bad = (column: string, expected: string) => new SupabaseMapError(table, column, expected);
  const numeric = (column: string, v: unknown): number => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    if (!Number.isFinite(n)) throw bad(column, 'a finite number');
    return n;
  };
  return {
    raw: (column: string): unknown => row[column],
    str(column: string): string {
      const v = row[column];
      if (typeof v !== 'string') throw bad(column, 'a string');
      return v;
    },
    strOrNull(column: string): string | null {
      const v = row[column];
      if (v === null || v === undefined) return null;
      if (typeof v !== 'string') throw bad(column, 'a string or null');
      return v;
    },
    num: (column: string): number => numeric(column, row[column]),
    numOrNull(column: string): number | null {
      const v = row[column];
      return v === null || v === undefined ? null : numeric(column, v);
    },
    int(column: string): number {
      const n = numeric(column, row[column]);
      if (!Number.isInteger(n)) throw bad(column, 'an integer');
      return n;
    },
    bool(column: string): boolean {
      const v = row[column];
      if (typeof v !== 'boolean') throw bad(column, 'a boolean');
      return v;
    },
    strings(column: string): string[] {
      const v = row[column];
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw bad(column, 'an array of strings');
      return v as string[];
    },
    fail: bad,
  };
}

/** A to-one embed arrives as an object (or a one-element array). Returns null when absent. */
function embedOne(table: string, column: string, value: unknown): Reader | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.length > 1) throw new SupabaseMapError(table, column, 'a single related row');
    return reader(table, value[0]);
  }
  return reader(table, value);
}

/** Real rating only: no reviews means "unrated" (0 / 0), whatever rating_avg says. */
function realRating(r: Reader): { rating: number; reviewCount: number } {
  const reviewCount = r.int('review_count');
  if (reviewCount < 0) throw r.fail('review_count', 'a non-negative integer');
  const avg = r.numOrNull('rating_avg');
  return { rating: reviewCount > 0 && avg !== null ? avg : 0, reviewCount };
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function fallbackBounds(lat: number, lng: number): City['bounds'] {
  const latSpan = FALLBACK_BOUNDS_LAT_SPAN;
  const lngSpan = latSpan / Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  return { north: lat + latSpan, south: lat - latSpan, east: lng + lngSpan, west: lng - lngSpan };
}

export function mapCity(value: unknown): City {
  const r = reader('cities', value);
  const lat = r.num('lat');
  const lng = r.num('lng');
  const edges = [r.numOrNull('bounds_north'), r.numOrNull('bounds_south'), r.numOrNull('bounds_east'), r.numOrNull('bounds_west')];
  const present = edges.filter((e) => e !== null).length;
  if (present !== 0 && present !== 4) throw r.fail('bounds_north', 'set together with the other bounds columns');
  const bounds =
    present === 4
      ? { north: edges[0] as number, south: edges[1] as number, east: edges[2] as number, west: edges[3] as number }
      : fallbackBounds(lat, lng);
  return {
    slug: r.str('slug'),
    name: r.str('name'),
    country: countryName(r.str('country_code')),
    lat,
    lng,
    bounds,
    isDemo: r.bool('is_demo'),
  };
}

const TIME = /^([01]\d|2[0-4]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/;

function hhmm(column: string, value: unknown): string {
  const m = typeof value === 'string' ? TIME.exec(value) : null;
  if (!m) throw new SupabaseMapError('restaurant_hours', column, 'a time of day');
  return `${m[1]}:${m[2]}`;
}

/** Weekday 0 = Sunday, as in the app. Days without a row are closed. */
export function mapHours(rows: unknown): OpeningHours {
  if (!Array.isArray(rows)) throw new SupabaseMapError('restaurant_hours', '(rows)', 'an array');
  const hours: OpeningHours = {};
  for (let d = 0; d <= 6; d++) hours[d] = null;
  const seen = new Set<number>();
  for (const row of rows) {
    const r = reader('restaurant_hours', row);
    const weekday = r.int('weekday');
    if (weekday < 0 || weekday > 6) throw r.fail('weekday', 'between 0 and 6');
    if (seen.has(weekday)) throw r.fail('weekday', 'unique per restaurant');
    seen.add(weekday);
    if (r.bool('is_closed')) continue;
    const opens = hhmm('opens', r.raw('opens'));
    const closes = hhmm('closes', r.raw('closes'));
    if (opens >= closes) throw r.fail('closes', 'later than opens (overnight hours are not supported)');
    hours[weekday] = [opens, closes];
  }
  return hours;
}

function assertTimezone(r: Reader, column: string): string {
  const tz = r.str(column);
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw r.fail(column, 'a valid IANA timezone');
  }
  return tz;
}

export function mapRestaurant(value: unknown): Restaurant {
  const r = reader('restaurants', value);
  const lat = r.numOrNull('lat');
  const lng = r.numOrNull('lng');
  if (lat === null || lng === null) throw r.fail('lat', 'set (the venue has no coordinates)');
  const price = r.numOrNull('price_level');
  if (price !== null && ![1, 2, 3, 4].includes(price)) throw r.fail('price_level', 'null or 1 to 4');
  const city = embedOne('cities', 'city', r.raw('city'));
  if (!city) throw r.fail('city', 'present');
  const cuisine = embedOne('cuisines', 'cuisine', r.raw('cuisine'));
  const { rating, reviewCount } = realRating(r);
  const followerCount = r.int('follower_count');
  if (followerCount < 0) throw r.fail('follower_count', 'a non-negative integer');
  return {
    id: r.str('id'),
    slug: r.str('slug'),
    name: r.str('name'),
    tagline: r.strOrNull('tagline') ?? '',
    description: r.strOrNull('description') ?? '',
    cuisine: cuisine ? cuisine.str('name') : 'Other',
    citySlug: city.str('slug'),
    address: r.strOrNull('address_line') ?? '',
    lat,
    lng,
    priceLevel: price as Restaurant['priceLevel'],
    rating,
    reviewCount,
    followerCount,
    cover: null,
    gallery: [],
    hours: mapHours(r.raw('hours')),
    tags: r.strings('tags'),
    timezone: assertTimezone(r, 'timezone'),
    isDemo: r.bool('is_demo'),
  };
}

export function mapDish(value: unknown): Dish {
  const r = reader('dishes', value);
  const category = r.str('menu_category');
  if (!(MENU_CATEGORIES as readonly string[]).includes(category)) throw r.fail('menu_category', 'a known menu category');
  const price = r.num('price');
  if (price < 0) throw r.fail('price', 'non-negative');
  const { rating, reviewCount } = realRating(r);
  return {
    id: r.str('id'),
    slug: r.str('slug'),
    restaurantId: r.str('restaurant_id'),
    name: r.str('name'),
    category: category as MenuCategory,
    description: r.strOrNull('description') ?? '',
    price,
    rating,
    reviewCount,
    image: null,
    tags: r.strings('tags'),
    customerPhotos: [],
    isAvailable: r.bool('is_available'),
    isDemo: r.bool('is_demo'),
  };
}
