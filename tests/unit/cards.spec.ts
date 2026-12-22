import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { SORT_OPTIONS, filterDishes, filterRestaurants, DEFAULT_FILTERS } from '@/lib/discovery';
import { hasRatings } from '@/lib/ratings';
import { dishFixture, restaurantFixture } from './fixtures';

// Components cannot be rendered in this runner (Playwright swaps in its own JSX runtime), so the card markup is
// covered by the browser tests against the loopback stub. Here: the logic they depend on, and source guards.
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test.describe('ratings helpers', () => {
  test('hasRatings follows the review count', () => {
    expect(hasRatings({ reviewCount: 0 })).toBe(false);
    expect(hasRatings({ reviewCount: 1 })).toBe(true);
  });

  test('only the two rating sorts are flagged as needing ratings', () => {
    expect(SORT_OPTIONS.filter((o) => o.needsRatings).map((o) => o.value)).toEqual(['rating', 'reviews']);
    expect(SORT_OPTIONS.find((o) => o.value === 'nearby')?.needsRatings).toBeUndefined();
  });

  test('unrated catalogue still filters and sorts without errors (recommended keeps a stable order)', () => {
    const rs = ['a', 'b', 'c'].map((id) => restaurantFixture({ id, slug: id, citySlug: 'x' }));
    expect(filterRestaurants(rs, { ...DEFAULT_FILTERS, sort: 'recommended' }, () => null).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    const ds = ['a', 'b'].map((id) => dishFixture({ id, restaurantId: rs[0].id }));
    const byId = new Map(rs.map((r) => [r.id, r]));
    expect(filterDishes(ds, byId, { ...DEFAULT_FILTERS, sort: 'recommended' }, new Set([rs[0].id]), () => null).map((d) => d.id)).toEqual(['a', 'b']);
  });
});

test.describe('card and filter source guards', () => {
  test('dish cards link by slug with an id fallback, never by id alone', () => {
    const src = read('components/dish/DishCard.tsx');
    expect(src).toContain('`/dish/${dish.slug ?? dish.id}`');
    expect(src).not.toMatch(/`\/dish\/\$\{dish\.id\}`/);
  });

  test('cards show "No ratings yet" instead of stars for unrated items; the map pin shows a dash', () => {
    for (const f of ['components/restaurant/RestaurantCard.tsx', 'components/dish/DishCard.tsx']) {
      expect(read(f)).toMatch(/hasRatings\(shown\) \? <Stars[^>]*\/> : <NoRatings \/>/);
    }
    const map = read('components/discover/MapView.tsx');
    expect(map).toContain("hasRatings(r) ? formatRating(r.rating) : '–'");
    expect(map).toContain("'no ratings yet'");
  });

  test('the demo badge and unavailable label are driven by record flags only', () => {
    expect(read('components/restaurant/RestaurantCard.tsx')).toContain('restaurant.isDemo && <DemoBadge />');
    const dish = read('components/dish/DishCard.tsx');
    expect(dish).toContain('dish.isDemo && <DemoBadge />');
    expect(dish).toContain('dish.isAvailable === false && <UnavailableLabel />');
  });

  test('detail pages follow the same rules: flags for the badges, "No ratings yet" for unrated items', () => {
    const restaurant = read('app/restaurant/[slug]/page.tsx');
    expect(restaurant).toContain('restaurant.isDemo && <DemoBadge />');
    const dish = read('app/dish/[id]/page.tsx');
    expect(dish).toContain('dish.isDemo && <DemoBadge />');
    expect(dish).toContain('dish.isAvailable === false && <UnavailableLabel />');
    for (const f of ['components/restaurant/RestaurantStats.tsx', 'components/dish/DishStats.tsx']) {
      expect(read(f)).toMatch(/hasRatings\(shown\) \? <Stars[^>]*\/> : <NoRatings \/>/);
    }
  });

  test('only this browser\'s own review is signed "Guest"; any other unknown author stays "RESTO member"', () => {
    expect(read('components/reviews/ReviewCard.tsx')).toContain("author?.name ?? (review.authorId === CURRENT_USER_ID ? 'Guest' : 'RESTO member')");
  });

  test('rating filters and sorts are gated on ratingsAvailable', () => {
    const bar = read('components/discover/FilterBar.tsx');
    expect(bar).toContain('disabled={r !== 0 && !ratingsAvailable}');
    expect(bar).toContain('o.needsRatings && !ratingsAvailable');
    expect(read('components/discover/DiscoveryBrowser.tsx')).toContain('ratingsAvailable={ratingsAvailable}');
  });
});
