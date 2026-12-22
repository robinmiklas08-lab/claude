'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { cn } from '@/lib/cn';
import { formatCount } from '@/lib/format';
import { useAppStore } from '@/lib/store';
import type { Dish, Post, Restaurant } from '@/lib/types';

export interface FeedAuthor {
  name: string;
  handle: string;
  hue: number;
  href?: string;
  isRestaurant: boolean;
}

export function PostCard({
  post,
  age,
  author,
  restaurant,
  dishes,
}: {
  post: Post;
  /** How long ago it was posted, e.g. "3d". Computed by the feed from one shared clock. */
  age: string;
  author: FeedAuthor;
  restaurant?: Restaurant;
  dishes: Dish[];
}) {
  const { state, toggleLike, toggleBookmark, toast } = useAppStore();
  const liked = state.likedPosts.includes(post.id);
  const saved = state.bookmarkedPosts.includes(post.id);
  const [showComments, setShowComments] = useState(false);
  const [draft, setDraft] = useState('');
  const [extraComments, setExtraComments] = useState<{ id: string; authorName: string; text: string }[]>([]);
  const likeCount = post.likes + (liked ? 1 : 0);

  const submitComment = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setExtraComments((c) => [...c, { id: `local-${Date.now()}`, authorName: 'kai.eats', text }]);
    setDraft('');
  };

  const comments = [...post.comments, ...extraComments];

  return (
    <article className="overflow-hidden rounded-3xl bg-card shadow-soft">
      <header className="flex items-center gap-3 px-4 py-3.5 md:px-5">
        <Avatar name={author.name} hue={author.hue} size={38} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate text-sm font-medium">
            {author.href ? <Link href={author.href} className="hover:text-accentText">{author.name}</Link> : author.name}
            {author.isRestaurant && (
              <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] uppercase tracking-wider text-canvas">Venue</span>
            )}
          </p>
          <p className="truncate text-xs text-muted">
            {author.isRestaurant ? restaurant?.cuisine : `@${author.handle}`}
            {restaurant && !author.isRestaurant ? ` · ${restaurant.name}` : ''}
            {' · '}
            {age}
          </p>
        </div>
        {restaurant && (
          <Link href={`/restaurant/${restaurant.slug}`} className="shrink-0 rounded-full border border-ink/15 px-3 py-1.5 text-xs hover:border-ink/40">
            View
          </Link>
        )}
      </header>

      <Photo src={post.image} alt={post.caption} aspect="aspect-square md:aspect-[4/3]" priority={false} />

      <div className="flex flex-col gap-3 px-4 py-4 md:px-5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => toggleLike(post.id)}
            aria-pressed={liked}
            aria-label={liked ? 'Unlike' : 'Like'}
            className={cn('flex items-center gap-1.5 text-sm transition-transform active:scale-90', liked ? 'text-accentText' : 'text-ink')}
          >
            <Icon name={liked ? 'heartFill' : 'heart'} size={22} />
          </button>
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            aria-expanded={showComments}
            aria-label="Comments"
            className="text-ink"
          >
            <Icon name="comment" size={22} />
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/feed#${post.id}`).catch(() => undefined);
              toast('Post link copied');
            }}
            aria-label="Share post"
            className="text-ink"
          >
            <Icon name="share" size={20} />
          </button>
          <button
            type="button"
            onClick={() => {
              toggleBookmark(post.id);
              toast(saved ? 'Removed from bookmarks' : 'Bookmarked');
            }}
            aria-pressed={saved}
            aria-label={saved ? 'Remove bookmark' : 'Bookmark'}
            className={cn('ml-auto transition-transform active:scale-90', saved ? 'text-accentText' : 'text-ink')}
          >
            <Icon name={saved ? 'bookmarkFill' : 'bookmark'} size={22} />
          </button>
        </div>

        <p className="text-sm font-medium">{formatCount(likeCount)} likes</p>
        <p className="text-sm leading-relaxed">
          <span className="font-medium">{author.handle}</span> {post.caption}
        </p>

        {dishes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {dishes.map((d) => (
              <Link key={d.id} href={`/dish/${d.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1.5 text-xs hover:bg-ink/10">
                <Icon name="sparkle" size={12} className="text-accentText" /> {d.name}
              </Link>
            ))}
          </div>
        )}

        {comments.length > 0 && !showComments && (
          <button type="button" onClick={() => setShowComments(true)} className="text-left text-xs text-muted">
            View all {comments.length} comments
          </button>
        )}
        {showComments && (
          <div className="flex flex-col gap-2 border-t border-ink/10 pt-3">
            {comments.map((c) => (
              <p key={c.id} className="text-sm">
                <span className="font-medium">{c.authorName}</span> {c.text}
              </p>
            ))}
            <form onSubmit={submitComment} className="mt-1 flex gap-2">
              <label className="sr-only" htmlFor={`c-${post.id}`}>Add a comment</label>
              <input
                id={`c-${post.id}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Add a comment…"
                className="h-10 flex-1 rounded-full bg-canvas px-4 text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
              <button type="submit" className="text-sm font-medium text-accentText disabled:opacity-40" disabled={!draft.trim()}>
                Post
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}

