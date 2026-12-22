/**
 * Built-in demo data (lib/data/seed.ts). This is the default data source.
 * All functions are async to match the Supabase implementation, even though they resolve instantly.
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
import type { Repository } from '@/lib/data/repository-types';

const delay = <T,>(value: T): Promise<T> => Promise.resolve(value);

export const demoRepository: Repository = {
  listCities: () => delay(CITIES),
  getCity: (slug) => delay(CITIES.find((c) => c.slug === slug)),

  listRestaurants: () => delay(RESTAURANTS),
  getRestaurantBySlug: (slug) => delay(RESTAURANTS.find((r) => r.slug === slug)),
  getRestaurantById: (id) => delay(RESTAURANTS.find((r) => r.id === id)),

  listDishes: () => delay(DISHES),
  getDish: (id) => delay(DISHES.find((d) => d.id === id)),
  listDishesForRestaurant: (restaurantId) => delay(DISHES.filter((d) => d.restaurantId === restaurantId)),

  listUsers: () => delay(USERS),
  getUser: (id) => delay(USERS.find((u) => u.id === id)),

  listReviews: () => delay(REVIEWS),
  /**
   * Write path for reviews. In-memory today: the caller keeps the optimistic
   * copy in client state. Supabase: INSERT with RLS + verification checks.
   */
  createReview: (review) => delay(review),
  listReviewsFor: (type, id) => delay(REVIEWS.filter((r) => r.target.type === type && r.target.id === id)),
  listReviewsByAuthor: (authorId) => delay(REVIEWS.filter((r) => r.authorId === authorId)),

  listPosts: () => delay(POSTS),
  listPostsForRestaurant: (restaurantId) => delay(POSTS.filter((p) => p.restaurantId === restaurantId)),

  listRewardTransactions: () => delay(INITIAL_TRANSACTIONS),
  listLoyaltyCards: () => delay(INITIAL_LOYALTY),
  listRedeemableRewards: () => delay(REDEEMABLE_REWARDS),
};
