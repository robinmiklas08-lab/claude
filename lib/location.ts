import type { City } from '@/lib/types';
import { distanceKm, nearestCity } from '@/lib/geo';

/** Coordinates are kept in memory only. They are never persisted. */
export interface Coords {
  lat: number;
  lng: number;
}

/** Beyond this distance from every supported city we don't auto-select a city. */
export const OUT_OF_AREA_KM = 150;

export type PositionResult =
  | { status: 'granted'; coords: Coords }
  | { status: 'denied' }
  | { status: 'unavailable' };

/** Returns the browser's geolocation permission state, or null when the Permissions API is missing. */
export async function queryGeolocationPermission(): Promise<PermissionState | null> {
  try {
    if (!navigator.permissions?.query) return null;
    const result = await navigator.permissions.query({ name: 'geolocation' });
    return result.state;
  } catch {
    return null;
  }
}

/**
 * Asks the browser for the current position once. Never throws:
 * denial and failure resolve to a status the UI can handle.
 */
export function requestCurrentPosition(timeoutMs = 10_000): Promise<PositionResult> {
  return new Promise((resolve) => {
    // Check the value, not just the key: some embedded browsers define geolocation as undefined.
    const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      resolve({ status: 'unavailable' });
      return;
    }
    try {
      geo.getCurrentPosition(
        (pos) => resolve({ status: 'granted', coords: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
        (err) => resolve(err.code === err.PERMISSION_DENIED ? { status: 'denied' } : { status: 'unavailable' }),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60_000 },
      );
    } catch {
      resolve({ status: 'unavailable' });
    }
  });
}

/** Result of matching the user's coordinates to the supported cities. */
export function matchCity(cities: City[], coords: Coords) {
  const city = nearestCity(cities, coords.lat, coords.lng);
  const km = distanceKm(coords.lat, coords.lng, city.lat, city.lng);
  return { city, km, inArea: km <= OUT_OF_AREA_KM };
}
