'use client';

import { NoRatings } from '@/components/ui/NoRatings';
import { Stars } from '@/components/ui/Stars';
import { formatCount, formatPrice } from '@/lib/format';
import { hasRatings } from '@/lib/ratings';
import { useRatingOverlay } from '@/lib/store';
import type { Dish } from '@/lib/types';

/** Dish-level price, rating and review count. Never includes restaurant ratings. */
export function DishStats({ dish }: { dish: Dish }) {
  const shown = useRatingOverlay().dish(dish);
  return (
    <div className="flex flex-wrap items-center gap-6 rounded-3xl bg-card p-5">
      <div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Price</p>
        <p className="font-serif text-2xl">{formatPrice(dish.price)}</p>
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Rating</p>
        {hasRatings(shown) ? <Stars value={shown.rating} /> : <NoRatings />}
      </div>
      <div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Reviews</p>
        <p className="font-serif text-2xl">{formatCount(shown.reviewCount)}</p>
      </div>
    </div>
  );
}
