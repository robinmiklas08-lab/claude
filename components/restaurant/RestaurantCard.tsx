'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { DemoBadge } from '@/components/ui/DemoBadge';
import { NoRatings } from '@/components/ui/NoRatings';
import { Stars } from '@/components/ui/Stars';
import { formatCount, isOpenNow, priceLabel } from '@/lib/format';
import { formatDistance } from '@/lib/discovery';
import { hasRatings } from '@/lib/ratings';
import { useAppStore, useRatingOverlay } from '@/lib/store';
import type { Restaurant } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useEffect, useState } from 'react';

export function RestaurantCard({
  restaurant,
  cityName,
  compact = false,
  distanceKm,
  responsive = false,
  selected = false,
}: {
  restaurant: Restaurant;
  cityName?: string;
  compact?: boolean;
  /** Real distance from the user's location. Omit when unknown; never estimate. */
  distanceKm?: number | null;
  /** Row layout on phones, stacked card from md up. One markup, no duplicate DOM. */
  responsive?: boolean;
  /** Highlighted when its map pin is selected, or when the user is hovering its pin. */
  selected?: boolean;
}) {
  const { state, toggleSavedRestaurant } = useAppStore();
  // Ratings include reviews posted this session. Computed here so every card agrees.
  const shown = useRatingOverlay().restaurant(restaurant);
  const saved = state.savedRestaurants.includes(restaurant.id);
  // Open status depends on the viewer's clock, so it is resolved after mount.
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => setOpen(isOpenNow(restaurant)), [restaurant]);

  return (
    <article
      className={cn(
        'group relative flex overflow-hidden rounded-3xl bg-card shadow-soft transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5',
        responsive ? 'flex-row md:flex-col' : 'flex-col',
        selected && 'ring-2 ring-accent ring-offset-2 ring-offset-canvas',
      )}
    >
      <Link href={`/restaurant/${restaurant.slug}`} className={cn('block', responsive && 'w-28 shrink-0 md:w-full')}>
        <Photo
          src={restaurant.cover}
          alt={`${restaurant.name} interior`}
          aspect={responsive ? 'md:aspect-[4/3]' : compact ? 'aspect-[16/10]' : 'aspect-[4/3]'}
          className={responsive ? 'h-full w-full md:h-auto' : undefined}
        >
          {restaurant.isDemo && <DemoBadge />}
        </Photo>
      </Link>
      <button
        type="button"
        onClick={() => toggleSavedRestaurant(restaurant.id)}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${restaurant.name} from saved` : `Save ${restaurant.name}`}
        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-canvas/90 text-ink shadow-soft backdrop-blur transition-transform active:scale-90"
      >
        <Icon name={saved ? 'bookmarkFill' : 'bookmark'} size={17} className={saved ? 'text-accentText' : undefined} />
      </button>
      {open !== null && (
        <span
          className={cn(
            'absolute left-3 top-3 rounded-full px-3 py-1 text-[11px] font-medium backdrop-blur',
            open ? 'bg-canvas/90 text-ink' : 'bg-ink/70 text-canvas',
          )}
        >
          {open ? 'Open now' : 'Closed'}
        </span>
      )}

      <div className={cn('flex flex-1 flex-col gap-3 p-5', responsive && 'min-w-0 py-4 pl-4 pr-12 md:py-5 md:pl-5 md:pr-5')}>
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">
            {restaurant.cuisine}
            {cityName ? ` · ${cityName}` : ''}
            {distanceKm != null ? ` · ${formatDistance(distanceKm)} away` : ''}
          </p>
          <Link href={`/restaurant/${restaurant.slug}`} className={cn('mt-1 block font-serif leading-snug text-ink hover:text-accentText', responsive ? 'text-lg md:text-xl' : 'text-xl')}>
            {restaurant.name}
          </Link>
          {!compact && <p className={cn('mt-1 line-clamp-2 text-sm text-muted', responsive && 'hidden md:block')}>{restaurant.tagline}</p>}
        </div>
        <div className={cn('mt-auto flex items-center justify-between border-t border-ink/10 pt-3', responsive && 'flex-wrap gap-x-3 gap-y-1')}>
          {hasRatings(shown) ? <Stars value={shown.rating} /> : <NoRatings />}
          <span className="text-xs text-muted">
            {hasRatings(shown) ? (
              <>
                {formatCount(shown.reviewCount)} reviews · <span className="text-ink">{priceLabel(restaurant.priceLevel)}</span>
              </>
            ) : (
              <span className="text-ink">{priceLabel(restaurant.priceLevel)}</span>
            )}
          </span>
        </div>
      </div>
    </article>
  );
}
