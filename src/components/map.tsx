import type { PinMapProps } from './map-types';

export type { LatLng, PinMapProps } from './map-types';

/**
 * Phones: no map yet. The web version (map.web.tsx) draws one with free
 * OpenFreeMap tiles; the phone app keeps "Use my current location", the
 * district list and the Google Maps buttons until a native map is added.
 */
export const MAP_AVAILABLE = false;

export function PinMap(_props: PinMapProps) {
  return null;
}
