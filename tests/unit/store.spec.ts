import { expect, test } from '@playwright/test';
import { initialState, STORAGE_KEYS } from '@/lib/store';
import { INITIAL_POINTS, INITIAL_SAVED_RESTAURANTS } from '@/lib/data/seed';
import type { City } from '@/lib/types';

const city = (slug: string): City => ({ slug, name: slug, country: 'Estonia', lat: 58, lng: 24, bounds: { north: 59, south: 57, east: 25, west: 23 } });

test.describe('app store: demo and Supabase mode are isolated', () => {
  test('each mode has its own storage key, and the demo key is unchanged', () => {
    expect(STORAGE_KEYS.demo).toBe('resto:state:v1');
    expect(STORAGE_KEYS.supabase).toBe('resto:state:supabase:v1');
    expect(STORAGE_KEYS.supabase).not.toBe(STORAGE_KEYS.demo);
    expect(STORAGE_KEYS.supabase.startsWith(STORAGE_KEYS.demo)).toBe(false);
  });

  test('demo starts exactly as before: tallinn, seeded saves, points and loyalty', () => {
    const s = initialState('demo', [city('anywhere')]);
    expect(s.citySlug).toBe('tallinn');
    expect(s.savedRestaurants).toEqual(INITIAL_SAVED_RESTAURANTS);
    expect(s.points).toBe(INITIAL_POINTS);
    expect(s.savedRestaurants.length).toBeGreaterThan(0);
    expect(s.loyalty.length).toBeGreaterThan(0);
    expect(s.hydrated).toBe(false);
    expect(initialState('demo', [])).toBe(initialState('demo', [city('x')])); // the one shared demo default
  });

  test('Supabase mode starts empty: nothing from the demo data leaks in', () => {
    const s = initialState('supabase', [city('parnu-demo'), city('other')]);
    expect(s.citySlug).toBe('parnu-demo');
    for (const list of [s.followingRestaurants, s.followingUsers, s.savedRestaurants, s.savedDishes, s.likedPosts, s.bookmarkedPosts, s.transactions, s.loyalty, s.userReviews]) {
      expect(list).toEqual([]);
    }
    expect(s.points).toBe(0);
    expect(s.settings).toEqual(initialState('demo', []).settings);
    expect(s.userCoords).toBeNull();
  });

  test('Supabase mode copes with no cities', () => {
    expect(initialState('supabase', []).citySlug).toBe('');
  });
});
