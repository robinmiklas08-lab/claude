import { isOpenNow } from '@/lib/format';
import type { Dish, Restaurant } from '@/lib/types';

/** Distance in km from the user to a restaurant, or null when the user's location is unknown. */
export type DistanceOf = (r: Restaurant) => number | null;

export type SortKey = 'recommended' | 'nearby' | 'rating' | 'reviews';
export type MinRating = 0 | 4 | 4.5;

/** Geographic box, used for "Search this area". Values are real latitudes and longitudes. */
export interface AreaBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface DiscoveryFilters {
  query: string;
  cuisines: string[]; // multi-select; empty = all cuisines
  prices: number[]; // restaurant price levels (1–4); used in restaurant mode only
  dishPriceBands: number[]; // indexes into DISH_PRICE_BANDS; used in dish mode only
  minRating: MinRating;
  openNow: boolean;
  maxKm: number | null; // distance cap; only applied when the user's location is known
  area: AreaBounds | null; // map area filter
  sort: SortKey;
}

export const DEFAULT_FILTERS: DiscoveryFilters = {
  query: '',
  cuisines: [],
  prices: [],
  dishPriceBands: [],
  minRating: 0,
  openNow: false,
  maxKm: null,
  area: null,
  sort: 'recommended',
};

/** Dish prices are real menu prices, so dish filters never use the restaurant's price level. */
export const DISH_PRICE_BANDS: { label: string; min: number; max: number }[] = [
  { label: 'Under €10', min: 0, max: 10 },
  { label: '€10–20', min: 10, max: 20 },
  { label: '€20–35', min: 20, max: 35 },
  { label: '€35 and up', min: 35, max: Infinity },
];

export const DISTANCE_OPTIONS_KM = [1, 3, 5, 10];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function inArea(lat: number, lng: number, area: AreaBounds | null): boolean {
  if (!area) return true;
  return lat <= area.north && lat >= area.south && lng <= area.east && lng >= area.west;
}

/** Weighted blend: quality first, with confidence from review volume. */
function recommendedScore(r: Restaurant): number {
  return r.rating * 0.7 + (Math.min(r.reviewCount, 500) / 500) * 0.3 * 5;
}

function passesRestaurantBasics(r: Restaurant, f: DiscoveryFilters, distanceOf: DistanceOf): boolean {
  if (f.cuisines.length && !f.cuisines.includes(r.cuisine)) return false;
  if (f.openNow && !isOpenNow(r)) return false;
  if (!inArea(r.lat, r.lng, f.area)) return false;
  if (f.maxKm != null) {
    const d = distanceOf(r);
    if (d == null || d > f.maxKm) return false;
  }
  return true;
}

export function filterRestaurants(list: Restaurant[], f: DiscoveryFilters, distanceOf: DistanceOf = () => null): Restaurant[] {
  const q = norm(f.query.trim());
  const out = list.filter((r) => {
    if (!passesRestaurantBasics(r, f, distanceOf)) return false;
    if (f.prices.length && (r.priceLevel === null || !f.prices.includes(r.priceLevel))) return false;
    if (r.rating < f.minRating) return false;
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
  const bands = f.dishPriceBands.map((i) => DISH_PRICE_BANDS[i]).filter(Boolean);
  const out = dishes.filter((d) => {
    if (!allowedRestaurantIds.has(d.restaurantId)) return false;
    const r = restaurantsById.get(d.restaurantId);
    if (!r) return false;
    if (!passesRestaurantBasics(r, f, distanceOf)) return false;
    if (bands.length && !bands.some((b) => d.price >= b.min && d.price < b.max)) return false;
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

export const SORT_OPTIONS: { value: SortKey; label: string; needsLocation?: boolean; needsRatings?: boolean }[] = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'nearby', label: 'Nearest to me', needsLocation: true },
  { value: 'rating', label: 'Highest rated', needsRatings: true },
  { value: 'reviews', label: 'Most reviewed', needsRatings: true },
];

/** Formats a distance for cards. Only call with a real, measured distance. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Number of active filter groups, for the Filters button badge. Search text and sort are not counted. */
export function activeFilterCount(f: DiscoveryFilters, mode: 'restaurants' | 'dishes'): number {
  let n = 0;
  if (f.cuisines.length) n++;
  if (mode === 'restaurants' ? f.prices.length : f.dishPriceBands.length) n++;
  if (f.minRating) n++;
  if (f.openNow) n++;
  if (f.maxKm != null) n++;
  if (f.area) n++;
  return n;
}
