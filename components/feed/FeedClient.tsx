'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PostCard, type FeedAuthor } from './PostCard';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAppStore } from '@/lib/store';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { newestFirst, postAgeLabel, rankForYou, wallClock } from '@/lib/feed';
import type { Dish, Post, Restaurant, User } from '@/lib/types';

export function FeedClient({
  posts,
  restaurants,
  users,
  dishes,
  renderedAt,
}: {
  posts: Post[];
  restaurants: Restaurant[];
  users: User[];
  dishes: Dish[];
  /** Server wall-clock time (see wallClock). The first render uses it so that it matches the server HTML. */
  renderedAt: number;
}) {
  const { state } = useAppStore();
  const [tab, setTab] = useState<'following' | 'foryou'>('foryou');
  const [clock, setClock] = useState(renderedAt);
  // The page is prerendered, possibly long ago: switch to the visitor's own time once hydration is done.
  useEffect(() => setClock(wallClock()), []);

  const restaurantsById = useMemo(() => new Map(restaurants.map((r) => [r.id, r])), [restaurants]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const dishesById = useMemo(() => new Map(dishes.map((d) => [d.id, d])), [dishes]);

  const followingSet = useMemo(
    () => new Set([...state.followingUsers, ...state.followingRestaurants, CURRENT_USER_ID]),
    [state.followingUsers, state.followingRestaurants],
  );

  const visible = useMemo(() => {
    if (tab === 'following') return newestFirst(posts).filter((p) => followingSet.has(p.authorId));
    return rankForYou(posts, clock);
  }, [posts, tab, followingSet, clock]);

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <SegmentedControl
        label="Feed"
        value={tab}
        onChange={setTab}
        className="self-center"
        options={[
          { value: 'foryou', label: 'For You' },
          { value: 'following', label: 'Following' },
        ]}
      />

      {visible.length === 0 ? (
        <EmptyState
          title="Nothing from your circle yet"
          body="Follow a few people or restaurants and their posts will show up here."
          action={<Link href="/search" className="rounded-full bg-ink px-5 py-2.5 text-sm text-canvas">Find people to follow</Link>}
        />
      ) : (
        visible.map((post) => {
          const restaurant = post.restaurantId ? restaurantsById.get(post.restaurantId) : undefined;
          let author: FeedAuthor;
          if (post.authorKind === 'restaurant') {
            const r = restaurantsById.get(post.authorId);
            author = { name: r?.name ?? 'RESTO venue', handle: r?.slug ?? 'venue', hue: 35, href: r ? `/restaurant/${r.slug}` : undefined, isRestaurant: true };
          } else {
            const u = usersById.get(post.authorId);
            author = { name: u?.name ?? 'RESTO member', handle: u?.handle ?? 'member', hue: u?.hue ?? 30, isRestaurant: false };
          }
          return (
            <PostCard
              key={post.id}
              post={post}
              age={postAgeLabel(post.createdAt, clock)}
              author={author}
              restaurant={restaurant}
              dishes={post.dishIds.map((id) => dishesById.get(id)).filter((d): d is Dish => Boolean(d))}
            />
          );
        })
      )}
    </div>
  );
}
