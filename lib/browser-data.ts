import { repo } from '@/lib/repository';
import type { BrowserData } from '@/components/discover/DiscoveryBrowser';

/** Server-side loader that shapes the data the browsing UI needs. */
export async function loadBrowserData(): Promise<BrowserData> {
  const [cities, restaurants, dishes] = await Promise.all([repo.listCities(), repo.listRestaurants(), repo.listDishes()]);
  return {
    cities,
    restaurants,
    dishes,
    restaurantNames: Object.fromEntries(restaurants.map((r) => [r.id, r.name])),
    cityNames: Object.fromEntries(cities.map((c) => [c.slug, c.name])),
  };
}
