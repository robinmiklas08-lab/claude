/**
 * Data access layer. Every read goes through here so the seed data can be
 * replaced by Supabase queries without touching pages or components.
 * All functions are async for that reason, even though they resolve instantly.
 */
import {
  CITIES,
  DISHES,
  INITIAL_LOYALTY,
  INITIAL_TRANSACTIONS,
  POSTS,
  REDEEMABLE_REWARDS,
  RESTAURANTS,
  REVIEWS,
  USERS,
} from '@/lib/data/seed';
import type { City, Dish, Post, Restaurant, Review, User } from '@/lib/types';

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

const delay = <T,>(value: T): Promise<T> => Promise.resolve(value);

export const repo = {
  listCities: (): Promise<City[]> => delay(CITIES),
  getCity: (slug: string): Promise<City | undefined> => delay(CITIES.find((c) => c.slug === slug)),

  listRestaurants: (): Promise<Restaurant[]> => delay(RESTAURANTS),
  getRestaurantBySlug: (slug: string): Promise<Restaurant | undefined> =>
    delay(RESTAURANTS.find((r) => r.slug === slug)),
  getRestaurantById: (id: string): Promise<Restaurant | undefined> =>
    delay(RESTAURANTS.find((r) => r.id === id)),

  listDishes: (): Promise<Dish[]> => delay(DISHES),
  getDish: (id: string): Promise<Dish | undefined> => delay(DISHES.find((d) => d.id === id)),
  listDishesForRestaurant: (restaurantId: string): Promise<Dish[]> =>
    delay(DISHES.filter((d) => d.restaurantId === restaurantId)),

  listUsers: (): Promise<User[]> => delay(USERS),
  getUser: (id: string): Promise<User | undefined> => delay(USERS.find((u) => u.id === id)),

  listReviews: (): Promise<Review[]> => delay(REVIEWS),
  /**
   * Write path for reviews. In-memory today: the caller keeps the optimistic
   * copy in client state. Supabase: INSERT with RLS + verification checks.
   */
  createReview: (review: Review): Promise<Review> => delay(review),
  listReviewsFor: (type: 'restaurant' | 'dish', id: string): Promise<Review[]> =>
    delay(REVIEWS.filter((r) => r.target.type === type && r.target.id === id)),
  listReviewsByAuthor: (authorId: string): Promise<Review[]> =>
    delay(REVIEWS.filter((r) => r.authorId === authorId)),

  listPosts: (): Promise<Post[]> => delay(POSTS),
  listPostsForRestaurant: (restaurantId: string): Promise<Post[]> =>
    delay(POSTS.filter((p) => p.restaurantId === restaurantId)),

  listRewardTransactions: () => delay(INITIAL_TRANSACTIONS),
  listLoyaltyCards: () => delay(INITIAL_LOYALTY),
  listRedeemableRewards: () => delay(REDEEMABLE_REWARDS),
};
