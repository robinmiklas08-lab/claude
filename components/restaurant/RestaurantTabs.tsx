'use client';

import { useState } from 'react';
import Link from 'next/link';
import { DishCard } from '@/components/dish/DishCard';
import { ReviewCard } from '@/components/reviews/ReviewCard';
import { ReviewComposer } from '@/components/reviews/ReviewComposer';
import { useTargetReviews } from '@/components/reviews/TargetReviews';
import { useRatingOverlay } from '@/lib/store';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { EmptyState } from '@/components/ui/EmptyState';
import { Photo } from '@/components/ui/Photo';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Icon } from '@/components/ui/Icon';
import { NoRatings } from '@/components/ui/NoRatings';
import { Stars } from '@/components/ui/Stars';
import { cn } from '@/lib/cn';
import { formatCount, timeAgo } from '@/lib/format';
import { hasRatings } from '@/lib/ratings';
import { useAppStore } from '@/lib/store';
import type { Dish, MenuCategory, Post, Restaurant, Review, User } from '@/lib/types';
import { MENU_ORDER } from '@/lib/menu';

type Tab = 'menu' | 'posts' | 'reviews';

export function RestaurantTabs({
  restaurant,
  dishes,
  posts,
  reviews,
  users,
}: {
  restaurant: Restaurant;
  dishes: Dish[];
  posts: Post[];
  reviews: Review[];
  users: Record<string, User>;
}) {
  const [tab, setTab] = useState<Tab>('menu');
  const [category, setCategory] = useState<MenuCategory | 'All'>('All');
  const target = { type: 'restaurant' as const, id: restaurant.id };
  const allReviews = useTargetReviews(reviews, target);
  const alreadyReviewed = allReviews.some((r) => r.authorId === CURRENT_USER_ID);

  const categories = MENU_ORDER.filter((c) => dishes.some((d) => d.category === c));
  const visibleDishes = category === 'All' ? dishes : dishes.filter((d) => d.category === category);

  return (
    <div className="flex flex-col gap-8">
      <SegmentedControl
        label="Restaurant sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'menu', label: `Menu · ${dishes.length}` },
          { value: 'posts', label: `Posts · ${posts.length}` },
          { value: 'reviews', label: `Reviews · ${allReviews.length}` },
        ]}
      />

      {tab === 'menu' && (
        <div className="flex flex-col gap-6">
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Menu categories">
            {(['All', ...categories] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={cn(
                  'shrink-0 rounded-full px-4 py-2 text-[13px] transition-colors',
                  category === c ? 'bg-ink text-canvas' : 'bg-card hover:bg-ink/10',
                )}
              >
                {c}
              </button>
            ))}
          </div>
          {visibleDishes.length === 0 ? (
            <EmptyState title="No dishes yet" body="This restaurant hasn’t published a menu." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleDishes.map((d) => (
                <DishCard key={d.id} dish={d} restaurantName={restaurant.name} layout="row" />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'posts' && (
        posts.length === 0 ? (
          <EmptyState title="No posts yet" body="Posts from the restaurant and its guests will appear here." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {posts.map((p) => (
              <Link key={p.id} href="/feed" className="group relative overflow-hidden rounded-2xl bg-card">
                <Photo src={p.image} alt={p.caption} aspect="aspect-square" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent p-4 pt-12 text-canvas">
                  <p className="line-clamp-2 text-sm">{p.caption}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs opacity-80">
                    <Icon name="heartFill" size={12} /> {formatCount(p.likes)} · {timeAgo(p.createdAt)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'reviews' && <ReviewsPanel reviews={reviews} users={users} restaurant={restaurant} alreadyReviewed={alreadyReviewed} />}
    </div>
  );
}

function ReviewsPanel({ reviews, users, restaurant, alreadyReviewed }: { reviews: Review[]; users: Record<string, User>; restaurant: Restaurant; alreadyReviewed: boolean }) {
  const { dataSource } = useAppStore();
  const all = useTargetReviews(reviews, { type: 'restaurant', id: restaurant.id });
  const shown = useRatingOverlay().restaurant(restaurant);
  const breakdown = [5, 4, 3, 2, 1].map((s) => ({ s, n: all.filter((r) => Math.round(r.rating) === s).length }));
  const total = Math.max(1, all.length);

  return (
    <div className="grid gap-8 md:grid-cols-[300px_1fr]">
      <aside className="flex flex-col gap-6 md:sticky md:top-28 md:self-start">
        <div className="flex flex-col gap-4 rounded-3xl bg-card p-6">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Restaurant rating</p>
          {hasRatings(shown) ? (
            <>
              <p className="font-serif text-5xl">{shown.rating.toFixed(1)}</p>
              <Stars value={shown.rating} />
            </>
          ) : (
            <NoRatings />
          )}
          <p className="text-xs text-muted">{formatCount(shown.reviewCount)} reviews on RESTO</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {breakdown.map(({ s, n }) => (
              <li key={s} className="flex items-center gap-3 text-xs">
                <span className="w-3 text-muted">{s}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(n / total) * 100}%` }} />
                </span>
                <span className="w-6 text-right text-muted">{n}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted">
            {dataSource === 'demo' ? 'Shown breakdown covers reviews loaded in this demo.' : 'Shown breakdown covers reviews loaded on this page.'}
          </p>
        </div>
        <ReviewComposer target={{ type: 'restaurant', id: restaurant.id }} targetName={restaurant.name} alreadyReviewed={alreadyReviewed} />
      </aside>
      <div className="flex flex-col gap-4">
        {all.length === 0 && <EmptyState title="No reviews yet" body="Be the first to share how the restaurant went." />}
        {all.map((r) => (
          <ReviewCard key={r.id} review={r} author={users[r.authorId]} />
        ))}
      </div>
    </div>
  );
}
