'use client';

import { useMemo, useState } from 'react';
import { DishCard } from '@/components/dish/DishCard';
import { RestaurantCard } from '@/components/restaurant/RestaurantCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/cn';
import { DEFAULT_FILTERS, filterDishes, filterRestaurants, type DiscoveryFilters, type DistanceOf } from '@/lib/discovery';
import { distanceKm as haversineKm } from '@/lib/geo';
import type { City, Dish, Restaurant } from '@/lib/types';
import { useAppStore, useRatingOverlay } from '@/lib/store';
import { FilterBar } from './FilterBar';
import { MapView } from './MapView';

type Mode = 'restaurants' | 'dishes';
type View = 'list' | 'map';

export interface BrowserData {
  cities: City[];
  restaurants: Restaurant[];
  dishes: Dish[];
  restaurantNames: Record<string, string>;
  cityNames: Record<string, string>;
}

/**
 * Shared browsing engine for Discover and Search.
 * Filters, sorting and the list/map toggle all live here.
 */
export function DiscoveryBrowser({
  data,
  variant,
  initialQuery = '',
  initialMode = 'restaurants',
}: {
  data: BrowserData;
  variant: 'discover' | 'search';
  initialQuery?: string;
  initialMode?: Mode;
}) {
  const { state } = useAppStore();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [view, setView] = useState<View>('list');
  const [filters, setFilters] = useState<DiscoveryFilters>({ ...DEFAULT_FILTERS, query: initialQuery });

  const city = data.cities.find((c) => c.slug === state.citySlug) ?? data.cities[0];
  const coords = state.userCoords;
  const nearbyAvailable = coords !== null;
  // Search never prompts for location. When sharing is on but no location is known, say why.
  const locationHint =
    variant === 'search' && state.settings.locationSharing && !coords
      ? state.locationStatus === 'denied'
        ? 'Location is blocked in your browser, so distances aren’t shown.'
        : state.locationStatus === 'requesting'
          ? null
          : 'Allow location on Discover to see how far each place is.'
      : null;

  // Real distances only: null when the user's location is unknown.
  const distanceOf: DistanceOf = useMemo(
    () => (r) => (coords ? haversineKm(coords.lat, coords.lng, r.lat, r.lng) : null),
    [coords],
  );
  // If "Nearest" was selected but location is lost, fall back to Recommended without changing the saved choice.
  const effectiveFilters: DiscoveryFilters =
    filters.sort === 'nearby' && !nearbyAvailable ? { ...filters, sort: 'recommended' } : filters;

  // Rated copies drive filtering and sorting, so minimum rating and "Highest rated" use live averages.
  const rate = useRatingOverlay();
  const ratedRestaurants = useMemo(() => data.restaurants.map((r) => rate.restaurant(r)), [data.restaurants, rate]);
  const ratedDishes = useMemo(() => data.dishes.map((d) => rate.dish(d)), [data.dishes, rate]);

  const cityRestaurants = useMemo(
    () => ratedRestaurants.filter((r) => r.citySlug === city.slug),
    [ratedRestaurants, city.slug],
  );
  const cuisines = useMemo(() => Array.from(new Set(cityRestaurants.map((r) => r.cuisine))).sort(), [cityRestaurants]);
  const restaurantsById = useMemo(() => new Map(ratedRestaurants.map((r) => [r.id, r])), [ratedRestaurants]);
  // Cards receive RAW records and apply the overlay themselves, so each average is applied exactly once.
  const rawRestaurantsById = useMemo(() => new Map(data.restaurants.map((r) => [r.id, r])), [data.restaurants]);
  const rawDishesById = useMemo(() => new Map(data.dishes.map((d) => [d.id, d])), [data.dishes]);

  const restaurantResults = useMemo(
    () => filterRestaurants(cityRestaurants, effectiveFilters, distanceOf),
    [cityRestaurants, effectiveFilters, distanceOf],
  );

  const allowedIds = useMemo(() => new Set(cityRestaurants.map((r) => r.id)), [cityRestaurants]);
  const dishResults = useMemo(
    () => (mode === 'dishes' ? filterDishes(ratedDishes, restaurantsById, effectiveFilters, allowedIds, distanceOf) : []),
    [mode, ratedDishes, restaurantsById, effectiveFilters, allowedIds, distanceOf],
  );

  const count = mode === 'restaurants' ? restaurantResults.length : dishResults.length;

  return (
    <div className="flex flex-col gap-6">
      {variant === 'search' && (
        <label className="relative block">
          <span className="sr-only">Search restaurants or dishes</span>
          <Icon name="search" size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            placeholder={mode === 'dishes' ? 'Try “cardamom bun” or “ramen”' : 'Try “Nordic” or “late night”'}
            className="h-16 w-full rounded-full border border-ink/10 bg-card pl-14 pr-6 font-serif text-xl text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
          />
        </label>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedControl
          label="Search type"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'restaurants', label: 'Restaurants' },
            { value: 'dishes', label: 'Dishes' },
          ]}
        />
        {mode === 'restaurants' && (
          <div className="inline-flex rounded-full bg-card p-1" role="group" aria-label="Layout">
            <IconToggle active={view === 'list'} label="List view" onClick={() => setView('list')} icon="list" />
            <IconToggle active={view === 'map'} label="Map view" onClick={() => setView('map')} icon="map" />
          </div>
        )}
      </div>

      {variant === 'discover' && (
        <div className="relative">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <label htmlFor="discover-search" className="sr-only">
            Search {mode}
          </label>
          <input
            id="discover-search"
            type="search"
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            placeholder={mode === 'dishes' ? `Search dishes in ${city.name}` : `Search restaurants in ${city.name}`}
            className="h-12 w-full rounded-full border border-ink/10 bg-card pl-11 pr-5 text-sm placeholder:text-muted focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15"
          />
        </div>
      )}

      {locationHint && (
        <p className="-mt-2 text-xs text-muted" aria-live="polite">
          {locationHint}
        </p>
      )}

      <FilterBar filters={filters} onChange={setFilters} cuisines={cuisines} resultCount={count} nearbyAvailable={nearbyAvailable} />

      {mode === 'restaurants' && view === 'map' && (
        restaurantResults.length ? (
          <MapView city={city} restaurants={restaurantResults} />
        ) : (
          <EmptyState title="Nothing matches" body="Try clearing a filter or widening the rating." />
        )
      )}

      {mode === 'restaurants' && view === 'list' && (
        restaurantResults.length ? (
          <div className={cn('grid gap-5 sm:grid-cols-2 xl:grid-cols-3')}>
            {restaurantResults.map((r) => (
              <RestaurantCard key={r.id} restaurant={rawRestaurantsById.get(r.id) ?? r} cityName={data.cityNames[r.citySlug]} distanceKm={distanceOf(r)} />
            ))}
          </div>
        ) : (
          <EmptyState title="No restaurants found" body="Adjust the filters, or try another cuisine." action={<ResetButton onReset={() => setFilters({ ...DEFAULT_FILTERS })} />} />
        )
      )}

      {mode === 'dishes' &&
        (dishResults.length ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
            {dishResults.map((d) => (
              <DishCard key={d.id} dish={rawDishesById.get(d.id) ?? d} restaurantName={data.restaurantNames[d.restaurantId] ?? ''} distanceKm={restaurantsById.get(d.restaurantId) ? distanceOf(restaurantsById.get(d.restaurantId)!) : null} />
            ))}
          </div>
        ) : (
          <EmptyState title="No dishes match" body="Dish search covers every restaurant in the selected city." action={<ResetButton onReset={() => setFilters({ ...DEFAULT_FILTERS })} />} />
        ))}
    </div>
  );
}

function IconToggle({ active, label, onClick, icon }: { active: boolean; label: string; onClick: () => void; icon: 'list' | 'map' }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn('flex h-9 w-10 items-center justify-center rounded-full transition-colors', active ? 'bg-ink text-canvas' : 'text-muted hover:text-ink')}
    >
      <Icon name={icon} size={17} />
    </button>
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  return (
    <button type="button" onClick={onReset} className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas">
      Reset filters
    </button>
  );
}
