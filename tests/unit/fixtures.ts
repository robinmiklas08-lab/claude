import type { Dish, OpeningHours, Restaurant } from '@/lib/types';

export function restaurantFixture(overrides: Partial<Restaurant> = {}): Restaurant {
  return {
    id: 'r-test',
    slug: 'test-restaurant',
    name: 'Test Restaurant',
    tagline: 'A test fixture',
    description: 'Fixture used by unit tests.',
    cuisine: 'Testing',
    citySlug: 'test-city',
    address: '1 Test Street',
    lat: 59,
    lng: 24,
    priceLevel: 2,
    rating: 0,
    reviewCount: 0,
    followerCount: 0,
    cover: null,
    gallery: [],
    hours: {},
    tags: [],
    loyalty: { rewardLabel: 'Free coffee', stampsForReward: 5 },
    ...overrides,
  };
}

export function dishFixture(overrides: Partial<Dish> = {}): Dish {
  return {
    id: 'd-test',
    restaurantId: 'r-test',
    name: 'Test dish',
    category: 'Mains',
    description: 'Fixture used by unit tests.',
    price: 12,
    rating: 0,
    reviewCount: 0,
    image: null,
    tags: [],
    customerPhotos: [],
    ...overrides,
  };
}

/** The same window on every day listed in `days` (0 = Sunday); null on the other days. */
export function hoursOn(days: number[], open: string, close: string): OpeningHours {
  const hours: OpeningHours = {};
  for (let d = 0; d <= 6; d++) hours[d] = days.includes(d) ? [open, close] : null;
  return hours;
}
