// The 3D map's side of the circuit locations (apps/server/src/geo): feed coordinates to
// longitude/latitude, and the compass bearing that shows the circuit the way the 2D map does.

import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface CircuitGeo {
  /** The point the metres are measured from: [longitude, latitude]. */
  origin: [number, number];
  /** Feed coordinates to metres from `origin`: east = a·x + b·y + c, north = d·x + e·y + f. */
  transform: [number, number, number, number, number, number];
  rms: number;
  source: string;
}

const EARTH = 6_371_008.8;
const RAD = Math.PI / 180;

/** Feed coordinates (the circuit outline's frame) to [longitude, latitude]. */
export function geoProjector(geo: CircuitGeo): (x: number, y: number) => [number, number] {
  const [a, b, c, d, e, f] = geo.transform;
  const [lon0, lat0] = geo.origin;
  const perLon = 1 / (EARTH * Math.cos(lat0 * RAD) * RAD);
  const perLat = 1 / (EARTH * RAD);
  return (x, y) => [lon0 + (a * x + b * y + c) * perLon, lat0 + (d * x + e * y + f) * perLat];
}

/**
 * The bearing (degrees clockwise from north) to put at the top of the map so that the circuit
 * looks as on the 2D map, which turns the outline by the circuit's `rotation`.
 */
export function bearingFor(geo: CircuitGeo, rotation: number): number {
  const th = rotation * RAD;
  // The 2D map's up, in feed coordinates.
  const ux = -Math.sin(th);
  const uy = Math.cos(th);
  const [a, b, , d, e] = geo.transform;
  const east = a * ux + b * uy;
  const north = d * ux + e * uy;
  return Math.atan2(east, north) / RAD;
}

/** Where the circuit is on Earth; none for circuits without a known location. */
export function useCircuitGeo(key: number | undefined, year: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['circuit-geo', key, year],
    queryFn: () => api<CircuitGeo>(`/api/circuits/${key}/${year}/geo`),
    enabled: enabled && Boolean(key && year),
    staleTime: Infinity,
    retry: false,
  });
}

/** Mapbox Standard's light presets. */
export type LightPreset = 'dawn' | 'day' | 'dusk' | 'night';

/**
 * How high the sun stands (degrees above the horizon) at a time and place, and whether it is
 * still rising: a low-precision solar position, plenty to light a map.
 */
export function sunAt(ms: number, [lon, lat]: [number, number]): { elevation: number; rising: boolean } {
  const d = ms / 86_400_000 - 10_957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const sidereal = (18.697374558 + 24.06570982441908 * d) * 15 * RAD + lon * RAD;
  const h = sidereal - ra;
  const elevation =
    Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD;
  return { elevation, rising: Math.sin(h) < 0 };
}

/** The light preset for the sun at a time and place: day, night, and dawn or dusk in between. */
export function lightAt(ms: number, at: [number, number]): LightPreset {
  const { elevation, rising } = sunAt(ms, at);
  if (elevation > 6) return 'day';
  if (elevation < -6) return 'night';
  return rising ? 'dawn' : 'dusk';
}
