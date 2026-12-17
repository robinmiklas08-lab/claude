'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { City } from '@/lib/types';
import { useAppStore } from '@/lib/store';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { useLocationView } from './useLocationView';

/**
 * Compact location line for Discover. Shows the city and one status word.
 * City choice and location detail sit behind "Change", so they don't push results down.
 */
export function LocationBar({ cities }: { cities: City[] }) {
  const { setCity, retryLocation } = useAppStore();
  const v = useLocationView();
  const { state, selectedCity } = v;
  const [open, setOpen] = useState(false);
  const short = shortStatus(v);
  const detail = describe(v);

  return (
    <section aria-label="Your location" className="rounded-3xl bg-card">
      <div className="flex items-center gap-3 px-4 py-3 md:px-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-canvas text-accentText">
          <Icon name="pin" size={17} />
        </span>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="truncate font-serif text-lg leading-tight">
            {selectedCity.name} <span className="text-sm text-muted">· {selectedCity.country}</span>
          </p>
          <p className="truncate text-xs text-muted">{short}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="location-panel"
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] text-ink transition-colors hover:bg-ink/10"
        >
          Change
          <Icon name="chevron" size={14} className={cn('transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open && (
        <div id="location-panel" className="flex flex-col gap-4 border-t border-ink/10 px-4 py-4 md:px-5">
          <div role="radiogroup" aria-label="Choose city" className="flex flex-wrap gap-2">
            {cities.map((c) => {
              const active = c.slug === selectedCity.slug;
              return (
                <button
                  key={c.slug}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCity(c.slug)}
                  className={cn(
                    'h-9 rounded-full px-3.5 text-[13px] transition-colors',
                    active ? 'bg-ink text-canvas' : 'bg-canvas text-ink hover:bg-ink/10',
                  )}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
          <p className="max-w-md text-xs text-muted">{detail}</p>
          <div className="flex flex-wrap items-center gap-4">
            {(state.locationStatus === 'unavailable' || state.locationStatus === 'denied') && (
              <Button variant="outline" size="sm" onClick={retryLocation}>
                {state.locationStatus === 'denied' ? 'Check again' : 'Try again'}
              </Button>
            )}
            {state.locationStatus === 'off' && (
              <Link href="/profile?tab=settings" className="text-xs text-accentText underline-offset-4 hover:underline">
                Open location settings
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function shortStatus(v: ReturnType<typeof useLocationView>): string {
  const { state, outOfArea, cityFromLocation, nearestKm } = v;
  switch (state.locationStatus) {
    case 'unknown':
    case 'requesting':
      return 'Finding your location…';
    case 'granted':
      if (outOfArea) return `Outside our cities · ${nearestKm} away`;
      if (cityFromLocation) return 'Near you';
      return state.citySource === 'manual' ? 'Your chosen city' : 'Showing this city';
    case 'off':
      return 'Location sharing is off';
    case 'denied':
      return 'Location blocked in browser';
    case 'unavailable':
      return 'Location unavailable';
  }
}

function describe(v: ReturnType<typeof useLocationView>): string {
  const { state, outOfArea, usingLocation } = v;
  switch (state.locationStatus) {
    case 'unknown':
    case 'requesting':
      return 'RESTO asks for your location once to show restaurants nearest you. It stays on this device.';
    case 'granted':
      if (outOfArea) return 'You’re outside our cities. Pick one to explore.';
      return usingLocation
        ? 'You picked this city. Your location still powers “Nearest to me”.'
        : 'Based on your location. Change city any time.';
    case 'off':
      return 'Choose a city to explore. Turn location sharing on in Settings to see places nearest you.';
    case 'denied':
      return 'Allow location in your browser’s site settings, then check again.';
    case 'unavailable':
      return 'We couldn’t read your location. Choose a city, or try again.';
  }
}
