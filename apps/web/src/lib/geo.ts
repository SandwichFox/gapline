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
