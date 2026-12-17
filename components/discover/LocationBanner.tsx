'use client';

import Link from 'next/link';
import type { City } from '@/lib/types';
import { useAppStore } from '@/lib/store';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useLocationView } from './useLocationView';

/**
 * Location status plus manual city fallback. Every status renders a usable
 * state: Discover always works with a chosen city, whatever the location outcome.
 */
export function LocationBanner({ cities }: { cities: City[] }) {
  const { setCity, retryLocation } = useAppStore();
  const v = useLocationView();
  const { state, selectedCity } = v;

  const copy = describe(v);

  return (
    <section aria-label="Your location" className="flex flex-col gap-5 rounded-3xl bg-card p-5 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-canvas text-accentText">
          <Icon name="pin" size={18} />
        </span>
        <div className="min-w-0" aria-live="polite">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">{copy.eyebrow}</p>
          <p className="font-serif text-xl">
            {selectedCity.name}, <span className="text-muted">{selectedCity.country}</span>
          </p>
          <p className="mt-1 max-w-md text-xs text-muted">{copy.body}</p>
          {(state.locationStatus === 'unavailable' || state.locationStatus === 'denied') && (
            <Button variant="outline" size="sm" className="mt-3" onClick={retryLocation}>
              {state.locationStatus === 'denied' ? 'Check again' : 'Try again'}
            </Button>
          )}
          {state.locationStatus === 'off' && (
            <Link href="/profile?tab=settings" className="mt-3 inline-block text-xs text-accentText underline-offset-4 hover:underline">
              Open location settings
            </Link>
          )}
        </div>
      </div>

      <div role="radiogroup" aria-label="Choose city" className="flex flex-wrap gap-2 md:justify-end">
        {cities.map((c) => {
          const active = c.slug === selectedCity.slug;
          return (
            <button
              key={c.slug}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setCity(c.slug)}
              className={
                'h-9 rounded-full px-3.5 text-[13px] transition-colors ' +
                (active ? 'bg-ink text-canvas' : 'bg-canvas text-ink hover:bg-ink/10')
              }
            >
              {c.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function describe(v: ReturnType<typeof useLocationView>): { eyebrow: string; body: string } {
  const { state, outOfArea, usingLocation, cityFromLocation, nearestKm } = v;
  switch (state.locationStatus) {
    case 'unknown':
    case 'requesting':
      return {
        eyebrow: 'Finding places near you',
        body: 'RESTO asks for your location once to show restaurants nearest you. It stays on this device.',
      };
    case 'granted':
      if (outOfArea) {
        return {
          eyebrow: 'Outside our cities',
          body: `You’re about ${nearestKm} from the nearest RESTO city. Pick a city below to explore.`,
        };
      }
      if (cityFromLocation) {
        return {
          eyebrow: 'Showing restaurants near you',
          body: 'Based on your location. Change city any time.',
        };
      }
      return {
        eyebrow: usingLocation ? 'Your city' : 'Showing restaurants in',
        body: usingLocation ? 'You picked this city. Your location still powers “Nearest to me”.' : 'Choose another city any time.',
      };
    case 'off':
      return {
        eyebrow: 'Location sharing is off',
        body: 'Choose a city to explore. Turn location sharing on in Settings to see places nearest you.',
      };
    case 'denied':
      return {
        eyebrow: 'Location is off',
        body: 'Choose a city to explore. To use your location, allow it in your browser’s site settings, then check again.',
      };
    case 'unavailable':
      return {
        eyebrow: 'Location unavailable',
        body: 'We couldn’t read your location. Choose a city below, or try again.',
      };
  }
}
