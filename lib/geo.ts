import type { City } from '@/lib/types';

/** Great-circle distance in kilometres. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function nearestCity(cities: City[], lat: number, lng: number): City {
  return cities.reduce((best, c) =>
    distanceKm(lat, lng, c.lat, c.lng) < distanceKm(lat, lng, best.lat, best.lng) ? c : best,
  );
}

/** Projects a coordinate into unclamped 0–100 percentage space (may fall outside the city box). */
export function projectRaw(city: City, lat: number, lng: number) {
  const { north, south, east, west } = city.bounds;
  return {
    x: ((lng - west) / (east - west)) * 100,
    y: ((north - lat) / (north - south)) * 100,
  };
}

/** Projects a coordinate into 0–100 percentage space for the stylised map, kept on screen. */
export function projectToMap(city: City, lat: number, lng: number) {
  const { x, y } = projectRaw(city, lat, lng);
  return { x: Math.min(96, Math.max(4, x)), y: Math.min(96, Math.max(4, y)) };
}

/** Inverse of projectRaw: percentage space back to latitude and longitude. */
export function unproject(city: City, x: number, y: number) {
  const { north, south, east, west } = city.bounds;
  return {
    lat: north - (y / 100) * (north - south),
    lng: west + (x / 100) * (east - west),
  };
}
