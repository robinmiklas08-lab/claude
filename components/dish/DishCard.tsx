'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { Stars } from '@/components/ui/Stars';
import { formatCount, formatPrice } from '@/lib/format';
import { formatDistance } from '@/lib/discovery';
import { useAppStore, useRatingOverlay } from '@/lib/store';
import type { Dish } from '@/lib/types';

export function DishCard({
  dish,
  restaurantName,
  layout = 'grid',
  distanceKm,
}: {
  dish: Dish;
  restaurantName: string;
  layout?: 'grid' | 'row';
  /** Distance of the dish's restaurant from the user. Omit when unknown. */
  distanceKm?: number | null;
}) {
  const venueLine = distanceKm != null ? `${restaurantName} · ${formatDistance(distanceKm)} away` : restaurantName;
  const { state, toggleSavedDish } = useAppStore();
  // Dish ratings only: restaurant reviews never change a dish's rating.
  const shown = useRatingOverlay().dish(dish);
  const saved = state.savedDishes.includes(dish.id);

  if (layout === 'row') {
    return (
      <article className="group flex gap-4 rounded-3xl bg-card p-3 pr-4 shadow-soft">
        <Link href={`/dish/${dish.id}`} className="w-28 shrink-0 md:w-32">
          <Photo src={dish.image} alt={dish.name} aspect="aspect-square" className="rounded-2xl" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col justify-between py-1">
          <div>
            <p className="truncate text-[11px] uppercase tracking-[0.16em] text-muted">{venueLine}</p>
            <Link href={`/dish/${dish.id}`} className="font-serif text-lg leading-snug hover:text-accentText">
              {dish.name}
            </Link>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Stars value={shown.rating} size={12} />
            <span className="text-sm font-medium">{formatPrice(dish.price)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => toggleSavedDish(dish.id)}
          aria-pressed={saved}
          aria-label={saved ? `Unsave ${dish.name}` : `Save ${dish.name}`}
          className="self-start text-ink/70 hover:text-accentText"
        >
          <Icon name={saved ? 'heartFill' : 'heart'} size={18} className={saved ? 'text-accentText' : undefined} />
        </button>
      </article>
    );
  }

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl bg-card shadow-soft">
      <Link href={`/dish/${dish.id}`}>
        <Photo src={dish.image} alt={dish.name} aspect="aspect-[5/4]" />
      </Link>
      <button
        type="button"
        onClick={() => toggleSavedDish(dish.id)}
        aria-pressed={saved}
        aria-label={saved ? `Unsave ${dish.name}` : `Save ${dish.name}`}
        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-canvas/90 shadow-soft backdrop-blur active:scale-90"
      >
        <Icon name={saved ? 'heartFill' : 'heart'} size={16} className={saved ? 'text-accentText' : 'text-ink'} />
      </button>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="truncate text-[11px] uppercase tracking-[0.16em] text-muted">{venueLine}</p>
        <Link href={`/dish/${dish.id}`} className="font-serif text-lg leading-snug hover:text-accentText">
          {dish.name}
        </Link>
        <div className="mt-auto flex items-center justify-between pt-2">
          <Stars value={shown.rating} size={12} />
          <span className="text-xs text-muted">
            {formatCount(shown.reviewCount)} · <span className="font-medium text-ink">{formatPrice(dish.price)}</span>
          </span>
        </div>
      </div>
    </article>
  );
}
