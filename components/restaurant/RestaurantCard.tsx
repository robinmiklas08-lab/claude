'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { Stars } from '@/components/ui/Stars';
import { formatCount, isOpenNow, priceLabel } from '@/lib/format';
import { formatDistance } from '@/lib/discovery';
import { useAppStore, useRatingOverlay } from '@/lib/store';
import type { Restaurant } from '@/lib/types';
import { cn } from '@/lib/cn';
import { useEffect, useState } from 'react';

export function RestaurantCard({
  restaurant,
  cityName,
  compact = false,
  distanceKm,
}: {
  restaurant: Restaurant;
  cityName?: string;
  compact?: boolean;
  /** Real distance from the user's location. Omit when unknown; never estimate. */
  distanceKm?: number | null;
}) {
  const { state, toggleSavedRestaurant } = useAppStore();
  // Ratings include reviews posted this session. Computed here so every card agrees.
  const shown = useRatingOverlay().restaurant(restaurant);
  const saved = state.savedRestaurants.includes(restaurant.id);
  // Open status depends on the viewer's clock, so it is resolved after mount.
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => setOpen(isOpenNow(restaurant)), [restaurant]);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl bg-card shadow-soft transition-transform duration-300 hover:-translate-y-0.5">
      <Link href={`/restaurant/${restaurant.slug}`} className="block">
        <Photo src={restaurant.cover} alt={`${restaurant.name} interior`} aspect={compact ? 'aspect-[16/10]' : 'aspect-[4/3]'} />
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

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">
            {restaurant.cuisine}
            {cityName ? ` · ${cityName}` : ''}
            {distanceKm != null ? ` · ${formatDistance(distanceKm)} away` : ''}
          </p>
          <Link href={`/restaurant/${restaurant.slug}`} className="mt-1 block font-serif text-xl leading-snug text-ink hover:text-accentText">
            {restaurant.name}
          </Link>
          {!compact && <p className="mt-1 line-clamp-2 text-sm text-muted">{restaurant.tagline}</p>}
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-ink/10 pt-3">
          <Stars value={shown.rating} />
          <span className="text-xs text-muted">
            {formatCount(shown.reviewCount)} reviews · <span className="text-ink">{priceLabel(restaurant.priceLevel)}</span>
          </span>
        </div>
      </div>
    </article>
  );
}
