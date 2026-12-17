'use client';

import { useLocationView } from './useLocationView';

/** Compact heading that reflects how the city was chosen. */
export function ResultsHeading({ mode }: { mode: 'restaurants' | 'dishes' }) {
  const v = useLocationView();
  const city = v.selectedCity.name;
  const noun = mode === 'dishes' ? 'Dishes' : 'Restaurants';

  let eyebrow = 'Explore';
  let title = `${noun} in ${city}`;
  if (v.cityFromLocation) {
    eyebrow = 'Near you';
    title = `${noun} near you in ${city}`;
  } else if (v.outOfArea) {
    eyebrow = 'Outside our cities';
    title = `${noun} in ${city}`;
  }

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-accentText">{eyebrow}</p>
      <h2 className="mt-1 font-serif text-2xl leading-tight md:text-3xl">{title}</h2>
    </div>
  );
}
