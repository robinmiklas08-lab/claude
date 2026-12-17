'use client';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { useLocationView } from './useLocationView';

/** Section heading that reflects how the city was chosen (location, manual, or unknown). */
export function ResultsHeading() {
  const v = useLocationView();
  const city = v.selectedCity.name;

  let eyebrow = 'Explore';
  let title = `Restaurants in ${city}`;
  let description = 'Ranked by rating and review volume. Switch to map view to see where they are.';

  if (v.cityFromLocation) {
    eyebrow = 'Near you';
    title = `Restaurants near you in ${city}`;
    description = 'Based on your location. Choose “Nearest to me” to sort by distance.';
  } else if (v.state.locationStatus === 'granted' && v.state.citySource === 'manual') {
    description = 'Your chosen city. Your location still powers “Nearest to me”.';
  } else if (v.outOfArea) {
    eyebrow = 'Outside our cities';
    description = `Showing ${city}. Pick a city below to explore another area.`;
  }

  return <SectionHeader eyebrow={eyebrow} title={title} description={description} level="h2" />;
}
