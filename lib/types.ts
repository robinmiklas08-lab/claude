export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface City {
  slug: string;
  name: string;
  country: string;
  lat: number;
  lng: number;
  /** Bounding box used to project coordinates onto the stylised map. */
  bounds: { north: number; south: number; east: number; west: number };
}

export interface OpeningHours {
  /** [open, close] in 24h "HH:MM", or null when closed that day. */
  [day: number]: [string, string] | null;
}

export interface LoyaltyProgram {
  rewardLabel: string;
  stampsForReward: number;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  cuisine: string;
  citySlug: string;
  address: string;
  lat: number;
  lng: number;
  priceLevel: 1 | 2 | 3 | 4;
  rating: number;
  reviewCount: number;
  followerCount: number;
  cover: string;
  gallery: string[];
  hours: OpeningHours;
  tags: string[];
  loyalty: LoyaltyProgram;
}

export type MenuCategory = 'Starters' | 'Mains' | 'Desserts' | 'Drinks' | 'Signature';

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  category: MenuCategory;
  description: string;
  price: number;
  rating: number;
  reviewCount: number;
  image: string;
  tags: string[];
  /** Dishes that customers photographed in the last weeks. */
  customerPhotos: string[];
}

export interface User {
  id: string;
  handle: string;
  name: string;
  city: string;
  bio: string;
  reviewCount: number;
  photoCount: number;
  followerCount: number;
  followingCount: number;
  /** Hue (0-360) used for the initials avatar. */
  hue: number;
}

export type ReviewTarget =
  | { type: 'restaurant'; id: string }
  | { type: 'dish'; id: string };

export interface Review {
  id: string;
  authorId: string;
  target: ReviewTarget;
  rating: number;
  text: string;
  createdAt: string; // ISO date
  photos: string[];
}

export type AuthorKind = 'user' | 'restaurant';

export interface PostComment {
  id: string;
  authorName: string;
  text: string;
}

export interface Post {
  id: string;
  kind: 'restaurant' | 'customer';
  authorKind: AuthorKind;
  authorId: string;
  image: string;
  caption: string;
  createdAt: string; // ISO date
  restaurantId?: string;
  dishIds: string[];
  likes: number;
  comments: PostComment[];
}

export interface RewardTransaction {
  id: string;
  createdAt: string;
  label: string;
  points: number;
  restaurantId?: string;
}

export interface LoyaltyCard {
  restaurantId: string;
  stamps: number;
}

export interface RedeemableReward {
  id: string;
  restaurantId: string;
  title: string;
  description: string;
  cost: number;
}
