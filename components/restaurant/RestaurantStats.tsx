'use client';

import type { ReactNode } from 'react';
import { NoRatings } from '@/components/ui/NoRatings';
import { Stars } from '@/components/ui/Stars';
import { formatCount, priceLabel } from '@/lib/format';
import { hasRatings } from '@/lib/ratings';
import { useRatingOverlay } from '@/lib/store';
import type { Restaurant } from '@/lib/types';

/** Restaurant-level rating and review count. Never includes dish ratings. */
export function RestaurantStats({ restaurant }: { restaurant: Restaurant }) {
  const shown = useRatingOverlay().restaurant(restaurant);
  return (
    <div className="grid grid-cols-3 divide-x divide-ink/10 rounded-3xl bg-card py-4">
      <Stat label="Rating">
        {hasRatings(shown) ? <Stars value={shown.rating} size={12} /> : <NoRatings />}
      </Stat>
      <Stat label="Reviews">
        <span className="font-serif text-xl">{formatCount(shown.reviewCount)}</span>
      </Stat>
      <Stat label="Price">
        <span className="font-serif text-xl">{priceLabel(restaurant.priceLevel)}</span>
      </Stat>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-2 text-center">
      <span className="text-[10px] uppercase tracking-[0.18em] text-muted">{label}</span>
      {children}
    </div>
  );
}
