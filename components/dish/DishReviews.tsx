'use client';

import { ReviewComposer } from '@/components/reviews/ReviewComposer';
import { TargetReviewList, useTargetReviews } from '@/components/reviews/TargetReviews';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import type { Dish, Review, User } from '@/lib/types';

/** Dish-only reviews. Dish ratings are never combined with restaurant ratings. */
export function DishReviews({ dish, seed, users }: { dish: Dish; seed: Review[]; users: Record<string, User> }) {
  const target = { type: 'dish' as const, id: dish.id };
  const all = useTargetReviews(seed, target);
  const alreadyReviewed = all.some((r) => r.authorId === CURRENT_USER_ID);

  return (
    <section className="grid gap-10 lg:grid-cols-[1.2fr_1fr]" aria-label="Dish reviews">
      <div className="flex flex-col gap-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-accentText">Reviews</p>
          <h2 className="mt-1 font-serif text-2xl md:text-3xl">What guests say about the dish</h2>
        </div>
        <TargetReviewList
          seed={seed}
          target={target}
          users={users}
          targetName={dish.name}
          emptyText="No dish reviews yet."
        />
      </div>
      <ReviewComposer target={target} targetName={dish.name} alreadyReviewed={alreadyReviewed} />
    </section>
  );
}
