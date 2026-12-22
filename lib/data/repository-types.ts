import type {
  City,
  Dish,
  LoyaltyCard,
  Post,
  RedeemableReward,
  Restaurant,
  Review,
  RewardTransaction,
  User,
} from '@/lib/types';

/**
 * The data access contract used by every page. Two implementations exist:
 * the built-in demo data (lib/data/demo-repository.ts) and a read-only Supabase
 * catalogue (lib/data/supabase-repository.ts). lib/repository.ts picks one.
 */
export interface Repository {
  listCities(): Promise<City[]>;
  getCity(slug: string): Promise<City | undefined>;

  listRestaurants(): Promise<Restaurant[]>;
  getRestaurantBySlug(slug: string): Promise<Restaurant | undefined>;
  getRestaurantById(id: string): Promise<Restaurant | undefined>;

  listDishes(): Promise<Dish[]>;
  getDish(id: string): Promise<Dish | undefined>;
  listDishesForRestaurant(restaurantId: string): Promise<Dish[]>;

  listUsers(): Promise<User[]>;
  getUser(id: string): Promise<User | undefined>;

  listReviews(): Promise<Review[]>;
  createReview(review: Review): Promise<Review>;
  listReviewsFor(type: 'restaurant' | 'dish', id: string): Promise<Review[]>;
  listReviewsByAuthor(authorId: string): Promise<Review[]>;

  listPosts(): Promise<Post[]>;
  listPostsForRestaurant(restaurantId: string): Promise<Post[]>;

  listRewardTransactions(): Promise<RewardTransaction[]>;
  listLoyaltyCards(): Promise<LoyaltyCard[]>;
  listRedeemableRewards(): Promise<RedeemableReward[]>;
}
