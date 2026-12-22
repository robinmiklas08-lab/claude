/**
 * Data access layer. Every read goes through here, so pages and components never know
 * where the data comes from. All functions are async.
 *
 * The source is chosen per call from RESTO_DATA_SOURCE (see lib/config.ts):
 *  - demo (default): the built-in demo data, unchanged.
 *  - supabase: a read-only catalogue from Supabase. Failures throw; there is no silent fallback to demo data.
 */
import { getDataSource, getSupabasePublicConfig } from '@/lib/config';
import { demoRepository } from '@/lib/data/demo-repository';
import type { Repository } from '@/lib/data/repository-types';
import { createSupabaseRepository } from '@/lib/data/supabase-repository';
import { createSupabasePublicClient, type PublicSupabaseClient } from '@/lib/supabase/public';

// The rating helpers live in lib/ratings.ts (pure, client-safe). Re-exported so existing imports keep working.
export { rateDish, rateRestaurant } from '@/lib/ratings';
export type { Repository } from '@/lib/data/repository-types';

// One stateless client per distinct configuration (the settings can differ between test runs).
let cached: { key: string; client: PublicSupabaseClient } | undefined;
function publicClient(): PublicSupabaseClient {
  const config = getSupabasePublicConfig();
  const key = `${config.url}\n${config.anonKey}`;
  if (!cached || cached.key !== key) cached = { key, client: createSupabasePublicClient(config) };
  return cached.client;
}

const supabaseRepository = createSupabaseRepository(publicClient);

const pick = (): Repository => (getDataSource() === 'supabase' ? supabaseRepository : demoRepository);

export const repo: Repository = {
  listCities: () => pick().listCities(),
  getCity: (slug) => pick().getCity(slug),

  listRestaurants: () => pick().listRestaurants(),
  getRestaurantBySlug: (slug) => pick().getRestaurantBySlug(slug),
  getRestaurantById: (id) => pick().getRestaurantById(id),

  listDishes: () => pick().listDishes(),
  getDish: (id) => pick().getDish(id),
  listDishesForRestaurant: (restaurantId) => pick().listDishesForRestaurant(restaurantId),

  listUsers: () => pick().listUsers(),
  getUser: (id) => pick().getUser(id),

  listReviews: () => pick().listReviews(),
  createReview: (review) => pick().createReview(review),
  listReviewsFor: (type, id) => pick().listReviewsFor(type, id),
  listReviewsByAuthor: (authorId) => pick().listReviewsByAuthor(authorId),

  listPosts: () => pick().listPosts(),
  listPostsForRestaurant: (restaurantId) => pick().listPostsForRestaurant(restaurantId),

  listRewardTransactions: () => pick().listRewardTransactions(),
  listLoyaltyCards: () => pick().listLoyaltyCards(),
  listRedeemableRewards: () => pick().listRedeemableRewards(),
};
