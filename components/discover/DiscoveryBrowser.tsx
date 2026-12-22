'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DishCard } from '@/components/dish/DishCard';
import { RestaurantCard } from '@/components/restaurant/RestaurantCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { cn } from '@/lib/cn';
import { DEFAULT_FILTERS, filterDishes, filterRestaurants, type DiscoveryFilters, type DistanceOf } from '@/lib/discovery';
import { distanceKm as haversineKm } from '@/lib/geo';
import { hasRatings } from '@/lib/ratings';
import type { City, Dish, Restaurant } from '@/lib/types';
import { useAppStore, useRatingOverlay } from '@/lib/store';
import { FilterBar, clearFilterGroups } from './FilterBar';
import { MapView } from './MapView';
import { ResultsHeading } from './ResultsHeading';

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
 * Search, mode, location, filters, list/map and the selection shared between pins and cards.
 */
export function DiscoveryBrowser({
  data,
  variant,
  initialQuery = '',
  initialMode = 'restaurants',
  locationSlot,
}: {
  data: BrowserData;
  variant: 'discover' | 'search';
  initialQuery?: string;
  initialMode?: Mode;
  /** Discover passes its compact location bar here, under the mode switch. */
  locationSlot?: ReactNode;
}) {
  const { state, dataSource } = useAppStore();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [view, setView] = useState<View>('list');
  const [filters, setFilters] = useState<DiscoveryFilters>({ ...DEFAULT_FILTERS, query: initialQuery });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Scroll the card rail only when a pin was tapped, never while hovering cards.
  const selectFromPin = useRef(false);
  const railRef = useRef<HTMLDivElement>(null);

  const city = data.cities.find((c) => c.slug === state.citySlug) ?? data.cities[0];
  const coords = state.userCoords;
  const locationKnown = coords !== null;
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
  // Rated copies drive filtering and sorting, so minimum rating and "Highest rated" use live averages.
  const rate = useRatingOverlay();
  const ratedRestaurants = useMemo(() => data.restaurants.map((r) => rate.restaurant(r)), [data.restaurants, rate]);
  const ratedDishes = useMemo(() => data.dishes.map((d) => rate.dish(d)), [data.dishes, rate]);
  // Rating filters and rating sorts only make sense once something has a real rating.
  const ratingsAvailable = useMemo(
    () => (mode === 'dishes' ? ratedDishes.some(hasRatings) : ratedRestaurants.some(hasRatings)),
    [mode, ratedDishes, ratedRestaurants],
  );
  // If "Nearest" or a distance cap was chosen but location is lost, ignore them without changing the saved choice.
  // Same for rating choices when no ratings exist (for example after switching between Restaurants and Dishes).
  const sortUnavailable = (filters.sort === 'nearby' && !locationKnown) || ((filters.sort === 'rating' || filters.sort === 'reviews') && !ratingsAvailable);
  // Drop rating choices that can no longer apply, so no hidden filter, chip or disabled sort stays selected.
  useEffect(() => {
    if (ratingsAvailable) return;
    setFilters((f) => (f.minRating || f.sort === 'rating' || f.sort === 'reviews' ? { ...f, minRating: 0, sort: f.sort === 'rating' || f.sort === 'reviews' ? 'recommended' : f.sort } : f));
  }, [ratingsAvailable]);
  const effectiveFilters: DiscoveryFilters = {
    ...filters,
    sort: sortUnavailable ? 'recommended' : filters.sort,
    maxKm: locationKnown ? filters.maxKm : null,
    minRating: ratingsAvailable ? filters.minRating : 0,
  };

  const cityRestaurants = useMemo(() => ratedRestaurants.filter((r) => r.citySlug === city.slug), [ratedRestaurants, city.slug]);
  const cuisines = useMemo(() => Array.from(new Set(cityRestaurants.map((r) => r.cuisine))).sort(), [cityRestaurants]);
  const restaurantsById = useMemo(() => new Map(ratedRestaurants.map((r) => [r.id, r])), [ratedRestaurants]);
  // Cards receive RAW records and apply the overlay themselves, so each average is applied exactly once.
  const rawRestaurantsById = useMemo(() => new Map(data.restaurants.map((r) => [r.id, r])), [data.restaurants]);
  const rawDishesById = useMemo(() => new Map(data.dishes.map((d) => [d.id, d])), [data.dishes]);

  // Pins show everything that matches, so areas outside the map box stay visible (muted).
  const pinRestaurants = useMemo(
    () => filterRestaurants(cityRestaurants, { ...effectiveFilters, area: null }, distanceOf),
    [cityRestaurants, effectiveFilters, distanceOf],
  );
  // The list also applies the map area, so "Search this area" narrows the results.
  const restaurantResults = useMemo(
    () => filterRestaurants(cityRestaurants, effectiveFilters, distanceOf),
    [cityRestaurants, effectiveFilters, distanceOf],
  );
  const inListIds = useMemo(() => new Set(restaurantResults.map((r) => r.id)), [restaurantResults]);

  const allowedIds = useMemo(() => new Set(cityRestaurants.map((r) => r.id)), [cityRestaurants]);
  const dishResults = useMemo(
    () => (mode === 'dishes' ? filterDishes(ratedDishes, restaurantsById, effectiveFilters, allowedIds, distanceOf) : []),
    [mode, ratedDishes, restaurantsById, effectiveFilters, allowedIds, distanceOf],
  );

  const count = mode === 'restaurants' ? restaurantResults.length : dishResults.length;

  // Keep the rail in step with the map: a tapped pin brings its card into view.
  useEffect(() => {
    if (view !== 'map' || !selectedId || !selectFromPin.current) return;
    const rail = railRef.current;
    const el = rail?.querySelector<HTMLElement>(`[data-card="${selectedId}"]`);
    if (!rail || !el) return;
    const horizontal = getComputedStyle(rail).flexDirection === 'row';
    if (horizontal) rail.scrollTo({ left: el.offsetLeft - rail.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
    else rail.scrollTo({ top: el.offsetTop - rail.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [selectedId, view]);

  const pickPin = (id: string | null) => {
    selectFromPin.current = true;
    setSelectedId(id);
  };
  const hoverCard = (id: string) => {
    selectFromPin.current = false;
    setSelectedId(id);
  };
  const resetAll = () => setFilters(clearFilterGroups(filters));

  const searchInput = (
    <label className="relative block">
      <span className="sr-only">Search {mode === 'dishes' ? 'dishes' : 'restaurants'}</span>
      <Icon name="search" size={variant === 'search' ? 20 : 18} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
      <input
        id={variant === 'discover' ? 'discover-search' : undefined}
        type="search"
        value={filters.query}
        onChange={(e) => setFilters({ ...filters, query: e.target.value })}
        placeholder={
          variant === 'search'
            ? mode === 'dishes'
              ? 'Try “cardamom bun” or “ramen”'
              : 'Try “Nordic” or “late night”'
            : mode === 'dishes'
              ? `Search dishes in ${city.name}`
              : `Search restaurants in ${city.name}`
        }
        className={cn(
          'w-full rounded-full border border-ink/10 bg-card pl-12 pr-5 text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15',
          variant === 'search' ? 'h-16 pl-14 pr-6 font-serif text-xl' : 'h-12 text-[15px] md:h-14',
        )}
      />
    </label>
  );

  // Nothing published yet (Supabase mode). Not a filter result, so there is nothing to clear.
  if (data.restaurants.length === 0) {
    return <EmptyState title="No restaurants yet" body="Restaurants will appear here as soon as they are published." />;
  }

  return (
    <div className="flex flex-col gap-5">
      {searchInput}

      <div className="flex items-center justify-between gap-3">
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
          <div className="inline-flex shrink-0 rounded-full bg-card p-1" role="group" aria-label="Layout">
            <IconToggle active={view === 'list'} label="List view" onClick={() => setView('list')} icon="list" />
            <IconToggle active={view === 'map'} label="Map view" onClick={() => setView('map')} icon="map" />
          </div>
        )}
      </div>

      {locationSlot}

      {variant === 'discover' && (
        <div className="hidden md:block">
          <ResultsHeading mode={mode} />
        </div>
      )}

      {locationHint && (
        <p className="-mt-2 text-xs text-muted" aria-live="polite">
          {locationHint}
        </p>
      )}

      {dataSource === 'supabase' && data.restaurants.some((r) => r.isDemo) && (
        <p className="-mt-2 text-xs text-muted">Demo data: fictional restaurants</p>
      )}

      <FilterBar
        filters={filters}
        onChange={setFilters}
        mode={mode}
        cuisines={cuisines}
        resultCount={count}
        locationKnown={locationKnown}
        sharingOn={state.settings.locationSharing}
        ratingsAvailable={ratingsAvailable}
      />

      {mode === 'restaurants' && view === 'map' && (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-start md:gap-5">
          <MapView
            city={city}
            restaurants={pinRestaurants}
            inListIds={inListIds}
            selectedId={selectedId}
            onSelect={pickPin}
            onSearchArea={(area) => setFilters({ ...filters, area })}
          />
          {restaurantResults.length ? (
            <div
              ref={railRef}
              className="relative -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 scrollbar-none md:mx-0 md:max-h-[560px] md:flex-col md:overflow-y-auto md:overflow-x-visible md:px-0 md:pb-0 md:pr-1"
              aria-label="Places on the map"
            >
              {restaurantResults.map((r) => (
                <div
                  key={r.id}
                  data-card={r.id}
                  onMouseEnter={() => hoverCard(r.id)}
                  onFocus={() => hoverCard(r.id)}
                  className="w-[17rem] shrink-0 snap-start md:w-auto"
                >
                  <RestaurantCard
                    restaurant={rawRestaurantsById.get(r.id) ?? r}
                    cityName={data.cityNames[r.citySlug]}
                    distanceKm={distanceOf(r)}
                    compact
                    selected={r.id === selectedId}
                  />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing in this area" body="Zoom out or clear the map area to see more places." action={<ResetButton onReset={resetAll} />} />
          )}
        </div>
      )}

      {mode === 'restaurants' && view === 'list' &&
        (restaurantResults.length ? (
          <div className={cn('grid gap-3 md:grid-cols-2 md:gap-5', state.settings.compactCards ? 'xl:grid-cols-4' : 'xl:grid-cols-3')}>
            {restaurantResults.map((r) => (
              <div key={r.id} data-card={r.id} onMouseEnter={() => hoverCard(r.id)} onFocus={() => hoverCard(r.id)}>
                <RestaurantCard
                  restaurant={rawRestaurantsById.get(r.id) ?? r}
                  cityName={data.cityNames[r.citySlug]}
                  distanceKm={distanceOf(r)}
                  responsive
                  compact={state.settings.compactCards}
                  selected={r.id === selectedId}
                />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No restaurants found" body="Adjust the filters, or try another cuisine." action={<ResetButton onReset={resetAll} />} />
        ))}

      {mode === 'dishes' &&
        (data.dishes.length === 0 ? (
          <EmptyState title="No dishes yet" body="Dishes will appear here once restaurants add their menus." />
        ) : dishResults.length ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
            {dishResults.map((d) => {
              const rest = restaurantsById.get(d.restaurantId);
              return (
                <DishCard
                  key={d.id}
                  dish={rawDishesById.get(d.id) ?? d}
                  restaurantName={data.restaurantNames[d.restaurantId] ?? ''}
                  distanceKm={rest ? distanceOf(rest) : null}
                />
              );
            })}
          </div>
        ) : (
          <EmptyState title="No dishes match" body="Dish search covers every restaurant in the selected city." action={<ResetButton onReset={resetAll} />} />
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
      Clear all filters
    </button>
  );
}
