import type { Dish, OpeningHours, Restaurant } from '@/lib/types';

export function restaurantFixture(overrides: Partial<Restaurant> = {}): Restaurant {
  return {
    id: 'r-test',
    slug: 'test-restaurant',
    name: 'Test Restaurant',
    tagline: 'A test fixture',
    description: 'Fixture used by unit tests.',
    cuisine: 'Testing',
    citySlug: 'test-city',
    address: '1 Test Street',
    lat: 59,
    lng: 24,
    priceLevel: 2,
    rating: 0,
    reviewCount: 0,
    followerCount: 0,
    cover: null,
    gallery: [],
    hours: {},
    tags: [],
    loyalty: { rewardLabel: 'Free coffee', stampsForReward: 5 },
    ...overrides,
  };
}

export function dishFixture(overrides: Partial<Dish> = {}): Dish {
  return {
    id: 'd-test',
    restaurantId: 'r-test',
    name: 'Test dish',
    category: 'Mains',
    description: 'Fixture used by unit tests.',
    price: 12,
    rating: 0,
    reviewCount: 0,
    image: null,
    tags: [],
    customerPhotos: [],
    ...overrides,
  };
}

/** The same window on every day listed in `days` (0 = Sunday); null on the other days. */
export function hoursOn(days: number[], open: string, close: string): OpeningHours {
  const hours: OpeningHours = {};
  for (let d = 0; d <= 6; d++) hours[d] = days.includes(d) ? [open, close] : null;
  return hours;
}

// ---- PostgREST-shaped rows (what Supabase returns), used by the Supabase mapper/repository tests ----

export const RESTAURANT_ID = '3c17a000-0000-4000-8000-000000000101';
export const DISH_ID = '3c17a000-0000-4000-8000-000000000201';

export function cityRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'parnu-demo', name: 'Pärnu (demo)', country_code: 'EE', lat: 58.386, lng: 24.497,
    bounds_north: null, bounds_south: null, bounds_east: null, bounds_west: null, is_demo: true,
    ...overrides,
  };
}

export function hoursRows(): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [{ weekday: 0, opens: null, closes: null, is_closed: true }];
  for (let d = 1; d <= 6; d++) rows.push({ weekday: d, opens: '11:00:00', closes: '21:00:00', is_closed: false });
  return rows;
}

export function restaurantRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: RESTAURANT_ID, slug: 'demo-tide-and-timber', name: 'Tide & Timber', tagline: 'Baltic seafood', description: 'Fictional venue.',
    address_line: 'Demo tänav 1 (fictional address)', lat: 58.3874, lng: 24.4932, timezone: 'Europe/Tallinn',
    price_level: 3, tags: ['demo', 'seafood'], rating_avg: null, review_count: 0, follower_count: 0, is_demo: true,
    cuisine: { name: 'Seafood' }, city: { slug: 'parnu-demo' }, hours: hoursRows(),
    ...overrides,
  };
}

export function dishRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: DISH_ID, restaurant_id: RESTAURANT_ID, slug: 'demo-birch-grilled-perch', name: 'Birch-grilled perch',
    description: 'Fictional dish.', menu_category: 'Mains', price: 24.5, tags: ['demo'], is_available: true, position: 1,
    rating_avg: null, review_count: 0, is_demo: true,
    ...overrides,
  };
}
