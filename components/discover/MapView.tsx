'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { City, Restaurant } from '@/lib/types';
import { projectToMap } from '@/lib/geo';
import { formatRating, priceLabel } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * Stylised, dependency-free map. Pins are projected from real coordinates.
 * Swap for Mapbox / Google Maps / Leaflet later by keeping the same props.
 */
export function MapView({ city, restaurants }: { city: City; restaurants: Restaurant[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = restaurants.find((r) => r.id === activeId) ?? null;
  const points = useMemo(
    () => restaurants.map((r) => ({ r, ...projectToMap(city, r.lat, r.lng) })),
    [city, restaurants],
  );

  return (
    <div className="relative h-[460px] overflow-hidden rounded-3xl bg-card shadow-soft md:h-[600px]">
      <svg className="absolute inset-0 h-full w-full text-ink/10" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`h${i}`} x1="0" x2="100" y1={(i + 1) * 10} y2={(i + 1) * 10} stroke="currentColor" strokeWidth="0.15" />
        ))}
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`v${i}`} x1={(i + 1) * 10} x2={(i + 1) * 10} y1="0" y2="100" stroke="currentColor" strokeWidth="0.15" />
        ))}
        <path d="M-5 70 C 25 60, 40 85, 70 72 S 110 40, 105 20" fill="none" stroke="#A58B68" strokeOpacity="0.35" strokeWidth="1.4" />
        <path d="M20 -5 C 30 30, 15 55, 35 105" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
        <path d="M60 -5 C 55 25, 75 60, 66 105" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" />
      </svg>
      <span className="absolute left-4 top-4 rounded-full bg-canvas/90 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-muted">
        {city.name} · {restaurants.length} places
      </span>

      {points.map(({ r, x, y }) => {
        const selected = r.id === activeId;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => setActiveId(selected ? null : r.id)}
            aria-label={`${r.name}, rated ${formatRating(r.rating)}`}
            aria-pressed={selected}
            style={{ left: `${x}%`, top: `${y}%` }}
            className={cn(
              'absolute flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium shadow-soft transition-transform',
              selected ? 'z-10 scale-110 bg-ink text-canvas' : 'bg-canvas text-ink hover:scale-105',
            )}
          >
            {formatRating(r.rating)}
          </button>
        );
      })}

      {active && (
        <div className="absolute inset-x-4 bottom-4 flex items-center gap-4 rounded-2xl bg-canvas p-4 shadow-soft md:inset-x-auto md:left-6 md:w-96">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-[0.16em] text-muted">
              {active.cuisine} · {priceLabel(active.priceLevel)}
            </p>
            <p className="truncate font-serif text-lg">{active.name}</p>
            <p className="truncate text-xs text-muted">{active.address}</p>
          </div>
          <Link href={`/restaurant/${active.slug}`} className="shrink-0 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas">
            View
          </Link>
        </div>
      )}
    </div>
  );
}
