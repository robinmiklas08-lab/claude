import { expect, test } from '@playwright/test';
import { fallbackBounds, mapCity, mapDish, mapHours, mapRestaurant, SupabaseMapError } from '@/lib/data/supabase-mappers';
import { isOpenNow } from '@/lib/format';
import { cityRow, dishRow, hoursRows, restaurantRow } from './fixtures';

test.describe('city mapper', () => {
  test('maps a demo city and builds fallback bounds when none are stored', () => {
    const c = mapCity(cityRow());
    expect(c).toMatchObject({ slug: 'parnu-demo', name: 'Pärnu (demo)', country: 'Estonia', lat: 58.386, lng: 24.497, isDemo: true });
    expect(c.bounds).toEqual(fallbackBounds(58.386, 24.497));
    expect(c.bounds.north - 58.386).toBeCloseTo(0.012, 6);
    expect(c.bounds.east).toBeGreaterThan(c.bounds.west);
  });

  test('fallback bounds contain the Step 3 demo restaurants (lat 58.3835-58.3889, lng 24.4921-24.5011)', () => {
    const { north, south, east, west } = fallbackBounds(58.386, 24.497);
    for (const [lat, lng] of [[58.3835, 24.4921], [58.3889, 24.5011]]) {
      expect(lat).toBeGreaterThan(south);
      expect(lat).toBeLessThan(north);
      expect(lng).toBeGreaterThan(west);
      expect(lng).toBeLessThan(east);
    }
  });

  test('stored bounds win; numeric strings are accepted; partial bounds are rejected', () => {
    const c = mapCity(cityRow({ bounds_north: '58.40', bounds_south: 58.37, bounds_east: 24.52, bounds_west: 24.47 }));
    expect(c.bounds).toEqual({ north: 58.4, south: 58.37, east: 24.52, west: 24.47 });
    expect(() => mapCity(cityRow({ bounds_north: 58.4 }))).toThrow(SupabaseMapError);
  });
});

test.describe('opening hours mapper', () => {
  test('trims seconds, maps closed and missing days to null', () => {
    const h = mapHours(hoursRows().slice(0, 3));
    expect(h[0]).toBeNull();
    expect(h[1]).toEqual(['11:00', '21:00']);
    expect(h[2]).toEqual(['11:00', '21:00']);
    for (const d of [3, 4, 5, 6]) expect(h[d]).toBeNull();
  });

  test('rejects overnight windows, duplicate weekdays and bad times', () => {
    expect(() => mapHours([{ weekday: 1, opens: '22:00:00', closes: '02:00:00', is_closed: false }])).toThrow(SupabaseMapError);
    expect(() => mapHours([{ weekday: 1, opens: '10:00:00', closes: '11:00:00', is_closed: false }, { weekday: 1, opens: '12:00:00', closes: '13:00:00', is_closed: false }])).toThrow(SupabaseMapError);
    expect(() => mapHours([{ weekday: 1, opens: '25:00:00', closes: '26:00:00', is_closed: false }])).toThrow(SupabaseMapError);
    expect(() => mapHours([{ weekday: 7, opens: null, closes: null, is_closed: true }])).toThrow(SupabaseMapError);
    expect(() => mapHours(null)).toThrow(SupabaseMapError);
  });
});

test.describe('restaurant mapper', () => {
  test('maps a venue with no real reviews to unrated 0/0 and keeps the demo flag', () => {
    const r = mapRestaurant(restaurantRow());
    expect(r).toMatchObject({
      slug: 'demo-tide-and-timber', name: 'Tide & Timber', cuisine: 'Seafood', citySlug: 'parnu-demo',
      address: 'Demo tänav 1 (fictional address)', lat: 58.3874, lng: 24.4932, priceLevel: 3,
      rating: 0, reviewCount: 0, followerCount: 0, cover: null, gallery: [], tags: ['demo', 'seafood'],
      timezone: 'Europe/Tallinn', isDemo: true,
    });
    expect(r.loyalty).toBeUndefined();
    expect(r.hours[1]).toEqual(['11:00', '21:00']);
  });

  test('real statistics come only from rating_avg / review_count / follower_count', () => {
    const r = mapRestaurant(restaurantRow({ rating_avg: 4.25, review_count: 8, follower_count: 31 }));
    expect([r.rating, r.reviewCount, r.followerCount]).toEqual([4.25, 8, 31]);
  });

  test('demo seed columns never influence the result, even if a row carries them', () => {
    const seeded = mapRestaurant(restaurantRow({ rating_seed: 4.6, review_count_seed: 124, follower_count_seed: 560 }));
    const plain = mapRestaurant(restaurantRow());
    expect(seeded).toEqual(plain);
    expect(JSON.stringify(seeded)).not.toMatch(/124|560|4\.6/);
    expect([seeded.rating, seeded.reviewCount, seeded.followerCount]).toEqual([0, 0, 0]);
  });

  test('a stray rating_avg without reviews is treated as unrated', () => {
    expect(mapRestaurant(restaurantRow({ rating_avg: 5, review_count: 0 })).rating).toBe(0);
  });

  test('nullable columns get neutral values; a missing cuisine becomes "Other"; null price stays null', () => {
    const r = mapRestaurant(restaurantRow({ tagline: null, description: null, address_line: null, price_level: null, cuisine: null }));
    expect([r.tagline, r.description, r.address, r.priceLevel, r.cuisine]).toEqual(['', '', '', null, 'Other']);
  });

  test('accepts to-one embeds as one-element arrays and PostgREST numeric strings', () => {
    const r = mapRestaurant(restaurantRow({ cuisine: [{ name: 'Italian' }], city: [{ slug: 'x-city' }], lat: '58.3874', lng: '24.4932' }));
    expect([r.cuisine, r.citySlug, r.lat, r.lng]).toEqual(['Italian', 'x-city', 58.3874, 24.4932]);
  });

  test('hours work end to end with the restaurant timezone', () => {
    const r = mapRestaurant(restaurantRow());
    expect(isOpenNow(r, new Date('2026-06-15T08:30:00Z'))).toBe(true); // Monday 11:30 in Tallinn
    expect(isOpenNow(r, new Date('2026-06-14T10:00:00Z'))).toBe(false); // Sunday: closed
  });

  test('invalid data throws a typed error that names the column but never echoes the value', () => {
    const secretish = 'value-that-must-not-leak-9f3a';
    const cases: Record<string, unknown>[] = [
      { price_level: 9 }, { timezone: secretish }, { tags: [secretish, 3] }, { review_count: -1 }, { follower_count: 1.5 },
      { lat: null }, { city: null }, { name: 42 }, { is_demo: secretish }, { hours: secretish },
    ];
    for (const patch of cases) {
      let error: unknown;
      try { mapRestaurant(restaurantRow(patch)); } catch (e) { error = e; }
      expect(error, JSON.stringify(Object.keys(patch))).toBeInstanceOf(SupabaseMapError);
      expect((error as Error).message).not.toContain(secretish);
      expect((error as SupabaseMapError).table).toBeTruthy();
    }
    expect(() => mapRestaurant(null)).toThrow(SupabaseMapError);
    expect(() => mapRestaurant([])).toThrow(SupabaseMapError);
  });
});

test.describe('dish mapper', () => {
  test('maps a dish: slug, availability, unrated 0/0, neutral image', () => {
    const d = mapDish(dishRow());
    expect(d).toMatchObject({
      slug: 'demo-birch-grilled-perch', name: 'Birch-grilled perch', category: 'Mains', price: 24.5,
      rating: 0, reviewCount: 0, image: null, customerPhotos: [], isAvailable: true, isDemo: true,
    });
  });

  test('an unavailable dish is still mapped, flagged as unavailable', () => {
    expect(mapDish(dishRow({ is_available: false })).isAvailable).toBe(false);
  });

  test('seed columns are ignored; real rating_avg counts only with reviews', () => {
    expect(mapDish(dishRow({ rating_seed: 4.9, review_count_seed: 77 }))).toEqual(mapDish(dishRow()));
    expect(mapDish(dishRow({ rating_avg: 4.5, review_count: 2 }))).toMatchObject({ rating: 4.5, reviewCount: 2 });
  });

  test('unknown menu category, negative price and wrong types throw', () => {
    expect(() => mapDish(dishRow({ menu_category: 'Snacks' }))).toThrow(SupabaseMapError);
    expect(() => mapDish(dishRow({ price: -1 }))).toThrow(SupabaseMapError);
    expect(() => mapDish(dishRow({ is_available: 'yes' }))).toThrow(SupabaseMapError);
    expect(() => mapDish(dishRow({ tags: 'demo' }))).toThrow(SupabaseMapError);
  });
});
