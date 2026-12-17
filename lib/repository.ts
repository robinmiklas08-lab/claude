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
