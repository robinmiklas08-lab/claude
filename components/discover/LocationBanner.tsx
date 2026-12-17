'use client';

import { useState } from 'react';
import type { City } from '@/lib/types';
import { nearestCity } from '@/lib/geo';
import { useAppStore } from '@/lib/store';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

export function LocationBanner({ cities }: { cities: City[] }) {
  const { state, setCity, setLocation, toast } = useAppStore();
  const [requesting, setRequesting] = useState(false);
  const current = cities.find((c) => c.slug === state.citySlug) ?? cities[0];

  const requestLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocation('unsupported');
      toast('Location is not available in this browser');
      return;
    }
    setRequesting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const city = nearestCity(cities, pos.coords.latitude, pos.coords.longitude);
        setLocation('granted', city.slug);
        setRequesting(false);
        toast(`Showing restaurants near ${city.name}`);
      },
      () => {
        setLocation('denied');
        setRequesting(false);
        toast('No problem — pick a city below');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
    );
  };

  return (
    <section aria-label="Your location" className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-canvas text-accent">
          <Icon name="pin" size={18} />
        </span>
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Showing restaurants in</p>
          <p className="font-serif text-xl">{current.name}, <span className="text-muted">{current.country}</span></p>
          {state.locationStatus === 'unknown' && (
            <p className="mt-1 text-xs text-muted">Allow location to see the places closest to you.</p>
          )}
          {state.locationStatus === 'denied' && <p className="mt-1 text-xs text-muted">Location is off. Choose a city instead.</p>}
        </div>
      </div>

      <div className="flex flex-col gap-3 md:items-end">
        {state.locationStatus !== 'granted' && state.locationStatus !== 'unsupported' && (
          <Button onClick={requestLocation} disabled={requesting} size="sm">
            <Icon name="pin" size={15} />
            {requesting ? 'Locating…' : 'Use my location'}
          </Button>
        )}
        <div role="radiogroup" aria-label="Choose city" className="flex flex-wrap gap-2">
          {cities.map((c) => {
            const active = c.slug === current.slug;
            return (
              <button
                key={c.slug}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCity(c.slug)}
                className={
                  'h-8 rounded-full px-3.5 text-[13px] transition-colors ' +
                  (active ? 'bg-ink text-canvas' : 'bg-canvas text-ink hover:bg-ink/10')
                }
              >
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
