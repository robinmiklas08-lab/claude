'use client';

import { useAppStore } from '@/lib/store';
import type { Review, ReviewTarget, User } from '@/lib/types';
import { ReviewCard } from './ReviewCard';

/** Merges seeded reviews with reviews the user posted this session, for one target. */
export function useTargetReviews(seed: Review[], target: ReviewTarget) {
  const { state } = useAppStore();
  const mine = state.userReviews.filter(
    (r) => r.target.type === target.type && r.target.id === target.id,
  );
  return [...mine, ...seed];
}

export function TargetReviewList({
  seed,
  target,
  users,
  targetName,
  emptyText,
}: {
  seed: Review[];
  target: ReviewTarget;
  users: Record<string, User>;
  targetName: string;
  emptyText: string;
}) {
  const all = useTargetReviews(seed, target);
  if (all.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  return (
    <div className="flex flex-col gap-4">
      {all.map((r) => (
        <ReviewCard key={r.id} review={r} author={users[r.authorId]} targetName={targetName} />
      ))}
    </div>
  );
}
