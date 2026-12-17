'use client';

import { matchCity } from '@/lib/location';
import { formatDistance } from '@/lib/discovery';
import { useAppStore } from '@/lib/store';
import type { City } from '@/lib/types';

/**
 * Derives what the UI should say about location and the selected city.
 * Shared by the location banner and the results heading so they never disagree.
 */
export function useLocationView() {
  const { state, cities } = useAppStore();
  const selectedCity: City = cities.find((c) => c.slug === state.citySlug) ?? cities[0];

  const match = state.userCoords ? matchCity(cities, state.userCoords) : null;
  const outOfArea = match !== null && !match.inArea;
  // Nearest supported city, and how far the user is from it (both real, measured values).
  const nearestKm = match ? formatDistance(match.km) : null;

  const usingLocation = state.locationStatus === 'granted' && match?.inArea === true;
  const cityFromLocation = usingLocation && state.citySource !== 'manual';

  return {
    state,
    selectedCity,
    matchedCity: match?.inArea ? match.city : null,
    outOfArea,
    nearestKm,
    usingLocation,
    cityFromLocation,
  };
}
