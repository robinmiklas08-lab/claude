import type { Dish, Restaurant, Review } from '@/lib/types';

/**
 * Rating aggregation. Restaurant and dish stats are computed separately:
 * a restaurant review only ever changes the restaurant, and a dish review
 * only ever changes the dish. Seeded values are the baseline; reviews posted
 * in this session are added on top as a running average.
 *
 * Supabase: replace this with a view or trigger that maintains
 * restaurant_stats and dish_stats. The call sites can stay the same.
 */
function blendAverage(baseRating: number, baseCount: number, reviewRatings: number[]): { rating: number; count: number } {
  const count = baseCount + reviewRatings.length;
  if (count === 0) return { rating: 0, count: 0 };
  const total = baseRating * baseCount + reviewRatings.reduce((a, b) => a + b, 0);
  return { rating: Math.round((total / count) * 100) / 100, count };
}

export function rateRestaurant(r: Restaurant, reviews: Review[]): Restaurant {
  const mine = reviews.filter((x) => x.target.type === 'restaurant' && x.target.id === r.id).map((x) => x.rating);
  if (mine.length === 0) return r;
  const { rating, count } = blendAverage(r.rating, r.reviewCount, mine);
  return { ...r, rating, reviewCount: count };
}

export function rateDish(d: Dish, reviews: Review[]): Dish {
  const mine = reviews.filter((x) => x.target.type === 'dish' && x.target.id === d.id).map((x) => x.rating);
  if (mine.length === 0) return d;
  const { rating, count } = blendAverage(d.rating, d.reviewCount, mine);
  return { ...d, rating, reviewCount: count };
}

/** True once at least one real review exists. Zero-review items show "No ratings yet", never 0.0. */
export function hasRatings(item: { reviewCount: number }): boolean {
  return item.reviewCount > 0;
}
