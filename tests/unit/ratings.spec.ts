import { expect, test } from '@playwright/test';
import { rateDish, rateRestaurant } from '@/lib/ratings';
import { rateDish as rateDishViaRepository, rateRestaurant as rateRestaurantViaRepository } from '@/lib/repository';
import type { Review } from '@/lib/types';
import { dishFixture, restaurantFixture } from './fixtures';

function review(target: Review['target'], rating: number): Review {
  return { id: `rv-${target.type}-${target.id}-${rating}`, authorId: 'u-test', target, rating, text: '', createdAt: '2026-01-01', photos: [] };
}

test.describe('rating helpers', () => {
  test('return the same object when there are no matching reviews', () => {
    const r = restaurantFixture({ rating: 4.5, reviewCount: 10 });
    const d = dishFixture({ rating: 4, reviewCount: 3 });
    expect(rateRestaurant(r, [])).toBe(r);
    expect(rateDish(d, [])).toBe(d);
    expect(rateRestaurant(r, [review({ type: 'restaurant', id: 'someone-else' }, 5)])).toBe(r);
  });

  test('blend a review into the running average and round to 2 decimals', () => {
    const r = restaurantFixture({ rating: 4, reviewCount: 2 });
    const out = rateRestaurant(r, [review({ type: 'restaurant', id: r.id }, 5)]);
    expect(out.rating).toBe(4.33);
    expect(out.reviewCount).toBe(3);
    expect(r.rating).toBe(4); // input is not mutated
  });

  test('an unrated item (rating 0, count 0) becomes rated by its first review', () => {
    const d = dishFixture({ rating: 0, reviewCount: 0 });
    const out = rateDish(d, [review({ type: 'dish', id: d.id }, 4)]);
    expect(out.rating).toBe(4);
    expect(out.reviewCount).toBe(1);
  });

  test('restaurant reviews never change a dish and dish reviews never change a restaurant', () => {
    const r = restaurantFixture({ id: 'same-id', rating: 3, reviewCount: 1 });
    const d = dishFixture({ id: 'same-id', rating: 3, reviewCount: 1 });
    const reviews = [review({ type: 'restaurant', id: 'same-id' }, 5), review({ type: 'dish', id: 'same-id' }, 1)];
    expect(rateRestaurant(r, reviews)).toMatchObject({ rating: 4, reviewCount: 2 });
    expect(rateDish(d, reviews)).toMatchObject({ rating: 2, reviewCount: 2 });
  });

  test('lib/repository still re-exports the same functions (public interface unchanged)', () => {
    expect(rateRestaurantViaRepository).toBe(rateRestaurant);
    expect(rateDishViaRepository).toBe(rateDish);
  });
});
