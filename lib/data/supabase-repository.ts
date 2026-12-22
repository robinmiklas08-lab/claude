/**
 * Read-only Supabase implementation of the Repository contract (catalogue only).
 *
 * - Explicit column lists (lib/data/supabase-columns.ts), never select('*').
 * - Query or mapping failures THROW. There is no fallback to demo data in Supabase mode.
 * - Reviews, posts, users and rewards have no backend yet: those reads return empty / undefined,
 *   and createReview rejects explicitly (writes are out of scope).
 * - Use from server code only (see lib/supabase/public.ts).
 */
import type { Repository } from '@/lib/data/repository-types';
import { CITY_SELECT, DISH_SELECT, RESTAURANT_SELECT } from '@/lib/data/supabase-columns';
import { mapCity, mapDish, mapRestaurant } from '@/lib/data/supabase-mappers';
import type { PublicSupabaseClient } from '@/lib/supabase/public';

/** PostgREST on Supabase returns at most 1000 rows per request by default. */
export const LIST_LIMIT = 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]+$/;

export class SupabaseQueryError extends Error {
  constructor(
    readonly table: string,
    readonly code: string | undefined,
    detail: string,
  ) {
    super(`Supabase query on ${table} failed${code ? ` (${code})` : ''}: ${detail.slice(0, 200)}`);
    this.name = 'SupabaseQueryError';
  }
}

interface QueryResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

async function rows(table: string, query: PromiseLike<QueryResult>): Promise<unknown[]> {
  const { data, error } = await query;
  if (error) throw new SupabaseQueryError(table, error.code, error.message);
  if (!Array.isArray(data)) throw new SupabaseQueryError(table, undefined, 'the response was not a list');
  if (data.length >= LIST_LIMIT) {
    throw new SupabaseQueryError(table, undefined, `the result reached the ${LIST_LIMIT}-row limit and may be truncated; add paging`);
  }
  return data;
}

export function createSupabaseRepository(getClient: () => PublicSupabaseClient): Repository {
  async function one<T>(table: string, query: PromiseLike<QueryResult>, map: (row: unknown) => T): Promise<T | undefined> {
    const found = await rows(table, query);
    return found.length === 0 ? undefined : map(found[0]);
  }

  const restaurants = () => getClient().from('restaurants').select(RESTAURANT_SELECT);
  const dishes = () => getClient().from('dishes').select(DISH_SELECT);

  return {
    async listCities() {
      const found = await rows('cities', getClient().from('cities').select(CITY_SELECT).order('name').order('slug').limit(LIST_LIMIT));
      return found.map(mapCity);
    },
    async getCity(slug) {
      if (!SLUG.test(slug)) return undefined;
      return one('cities', getClient().from('cities').select(CITY_SELECT).eq('slug', slug).limit(1), mapCity);
    },

    async listRestaurants() {
      const found = await rows('restaurants', restaurants().order('name').order('id').limit(LIST_LIMIT));
      return found.map(mapRestaurant);
    },
    async getRestaurantBySlug(slug) {
      if (!SLUG.test(slug)) return undefined;
      return one('restaurants', restaurants().eq('slug', slug).limit(1), mapRestaurant);
    },
    async getRestaurantById(id) {
      if (!UUID.test(id)) return undefined;
      return one('restaurants', restaurants().eq('id', id).limit(1), mapRestaurant);
    },

    async listDishes() {
      const found = await rows('dishes', dishes().order('restaurant_id').order('position').order('name').limit(LIST_LIMIT));
      return found.map(mapDish);
    },
    /** Accepts the dish id (uuid) or its slug. */
    async getDish(idOrSlug) {
      if (UUID.test(idOrSlug)) return one('dishes', dishes().eq('id', idOrSlug).limit(1), mapDish);
      if (SLUG.test(idOrSlug)) return one('dishes', dishes().eq('slug', idOrSlug).limit(1), mapDish);
      return undefined;
    },
    async listDishesForRestaurant(restaurantId) {
      if (!UUID.test(restaurantId)) return [];
      const found = await rows('dishes', dishes().eq('restaurant_id', restaurantId).order('position').order('name').limit(LIST_LIMIT));
      return found.map(mapDish);
    },

    // No backend for these yet (authentication, reviews, social and rewards are later steps).
    listUsers: async () => [],
    getUser: async () => undefined,
    listReviews: async () => [],
    createReview: () => Promise.reject(new Error('Writing reviews is not available in Supabase mode yet.')),
    listReviewsFor: async () => [],
    listReviewsByAuthor: async () => [],
    listPosts: async () => [],
    listPostsForRestaurant: async () => [],
    listRewardTransactions: async () => [],
    listLoyaltyCards: async () => [],
    listRedeemableRewards: async () => [],
  };
}
