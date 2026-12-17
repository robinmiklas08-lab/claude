import { isOpenNow } from '@/lib/format';
import type { Dish, Restaurant } from '@/lib/types';

/** Distance in km from the user to a restaurant, or null when the user's location is unknown. */
export type DistanceOf = (r: Restaurant) => number | null;

export type SortKey = 'recommended' | 'nearby' | 'rating' | 'reviews';
export type MinRating = 0 | 4 | 4.5;

export interface DiscoveryFilters {
  query: string;
  cuisine: string | null;
  prices: number[]; // selected price levels; empty = any
  minRating: MinRating;
  openNow: boolean;
  sort: SortKey;
}

export const DEFAULT_FILTERS: DiscoveryFilters = {
  query: '',
  cuisine: null,
  prices: [],
  minRating: 0,
  openNow: false,
  sort: 'recommended',
};

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Weighted blend: quality first, with confidence from review volume. */
function recommendedScore(r: Restaurant): number {
  return r.rating * 0.7 + (Math.min(r.reviewCount, 500) / 500) * 0.3 * 5;
}

export function filterRestaurants(list: Restaurant[], f: DiscoveryFilters, distanceOf: DistanceOf = () => null): Restaurant[] {
  const q = norm(f.query.trim());
  const out = list.filter((r) => {
    if (f.cuisine && r.cuisine !== f.cuisine) return false;
    if (f.prices.length && !f.prices.includes(r.priceLevel)) return false;
    if (r.rating < f.minRating) return false;
    if (f.openNow && !isOpenNow(r)) return false;
    if (q) {
      const hay = norm([r.name, r.cuisine, r.tagline, r.tags.join(' ')].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return sortRestaurants(out, f.sort, distanceOf);
}

export function sortRestaurants(list: Restaurant[], sort: SortKey, distanceOf: DistanceOf = () => null): Restaurant[] {
  const copy = [...list];
  if (sort === 'nearby') {
    // Unknown distances sink to the bottom instead of pretending to be close.
    return copy.sort((a, b) => (distanceOf(a) ?? Infinity) - (distanceOf(b) ?? Infinity));
  }
  if (sort === 'rating') return copy.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
  if (sort === 'reviews') return copy.sort((a, b) => b.reviewCount - a.reviewCount);
  return copy.sort((a, b) => recommendedScore(b) - recommendedScore(a));
}

export function filterDishes(
  dishes: Dish[],
  restaurantsById: Map<string, Restaurant>,
  f: DiscoveryFilters,
  allowedRestaurantIds: Set<string>,
  distanceOf: DistanceOf = () => null,
): Dish[] {
  const q = norm(f.query.trim());
  const out = dishes.filter((d) => {
    if (!allowedRestaurantIds.has(d.restaurantId)) return false;
    const r = restaurantsById.get(d.restaurantId);
    if (!r) return false;
    if (f.cuisine && r.cuisine !== f.cuisine) return false;
    if (f.prices.length && !f.prices.includes(r.priceLevel)) return false;
    if (d.rating < f.minRating) return false;
    if (q) {
      const hay = norm([d.name, d.description, d.category, d.tags.join(' '), r.name].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  // Dish ratings and restaurant ratings are never mixed: each sort uses its own field.
  if (f.sort === 'nearby') {
    return out.sort((a, b) => {
      const da = distanceOf(restaurantsById.get(a.restaurantId)!) ?? Infinity;
      const db = distanceOf(restaurantsById.get(b.restaurantId)!) ?? Infinity;
      return da - db || b.rating - a.rating;
    });
  }
  if (f.sort === 'rating') return out.sort((a, b) => b.rating - a.rating);
  if (f.sort === 'reviews') return out.sort((a, b) => b.reviewCount - a.reviewCount);
  return out.sort((a, b) => b.rating * 0.7 + (Math.min(b.reviewCount, 300) / 300) * 1.5 - (a.rating * 0.7 + (Math.min(a.reviewCount, 300) / 300) * 1.5));
}

export const SORT_OPTIONS: { value: SortKey; label: string; needsLocation?: boolean }[] = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'nearby', label: 'Nearest to me', needsLocation: true },
  { value: 'rating', label: 'Highest rated' },
  { value: 'reviews', label: 'Most reviewed' },
];

/** Formats a distance for cards. Only call with a real, measured distance. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round(km * 1000 / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}
