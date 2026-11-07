// Where a circuit is on Earth, for the 3D map. Car positions and MultiViewer's outlines share a
// flat coordinate system of their own (1/10 m, y up) with no geographic reference, so each outline
// is fitted onto the real circuit's centreline from bacinger/f1-circuits (MIT licence, see
// ./README.md): a rotation, scale and offset taking feed coordinates to metres east and north of
// a point on the map.

import { fitCircuit } from '../game/align';
import data from './circuits.json' with { type: 'json' };

export interface GeoCircuit {
  /** The dataset's id, e.g. `bh-2002`. */
  id: string;
  /** F1's circuit key, where known. */
  key?: number | null;
  /** The circuit's name and place, to match circuits without a key. */
  names: string[];
  /** The centreline, [longitude, latitude]. */
  line: [number, number][];
}

export interface CircuitGeo {
  /** The point the metres are measured from: [longitude, latitude]. */
  origin: [number, number];
  /** Feed coordinates to metres from `origin`: east = a·x + b·y + c, north = d·x + e·y + f. */
  transform: [number, number, number, number, number, number];
  /** How far, in metres, the fitted outline lies from the centreline on average. */
  rms: number;
  /** The dataset entry used. */
  source: string;
}

const CIRCUITS = data as GeoCircuit[];
const EARTH = 6_371_008.8;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The circuit with this F1 key, or else one whose name or place matches `name`. */
export function findGeoCircuit(
  key: number,
  name: string | undefined,
  circuits: readonly GeoCircuit[] = CIRCUITS,
): GeoCircuit | undefined {
  const byKey = circuits.find((c) => c.key === key);
  if (byKey) return byKey;
  const n = name ? norm(name) : '';
  if (!n) return undefined;
  return circuits.find((c) =>
    c.names.some((m) => {
      const k = norm(m);
      return k === n || (k.length > 3 && n.length > 3 && (k.includes(n) || n.includes(k)));
    }),
  );
}

/** Degrees to metres east and north of `origin` (an equirectangular projection: fine for a circuit). */
export function toMetres(origin: [number, number], [lon, lat]: [number, number]): [number, number] {
  const rad = Math.PI / 180;
  return [(lon - origin[0]) * rad * EARTH * Math.cos(origin[1] * rad), (lat - origin[1]) * rad * EARTH];
}

/** Metres east and north of `origin` back to [longitude, latitude]. */
export function toLonLat(origin: [number, number], [e, n]: [number, number]): [number, number] {
  const rad = Math.PI / 180;
  return [origin[0] + e / (EARTH * Math.cos(origin[1] * rad) * rad), origin[1] + n / (EARTH * rad)];
}

/**
 * Fits an outline (feed coordinates, in lap order) onto `geo`'s centreline. Undefined when the two
 * don't match: another layout, or a centreline too coarse to tell.
 */
export function fitGeo(outline: { x: readonly number[]; y: readonly number[] }, geo: GeoCircuit) {
  const line = geo.line.slice();
  // A closed LineString repeats its first point.
  const first = line[0];
  const last = line[line.length - 1];
  if (first && last && first[0] === last[0] && first[1] === last[1]) line.pop();
  if (line.length < 20 || outline.x.length < 20) return undefined;
  const origin: [number, number] = [
    line.reduce((s, p) => s + p[0], 0) / line.length,
    line.reduce((s, p) => s + p[1], 0) / line.length,
  ];
  // The centreline in feed units (1/10 m), so that the fit's scale is about 1.
  const metres = line.map((p) => toMetres(origin, p));
  const gx = metres.map((p) => p[0] * 10);
  const gy = metres.map((p) => p[1] * 10);

  const n = Math.min(outline.x.length, outline.y.length);
  const cum = [0];
  for (let i = 1; i < n; i++)
    cum.push(cum[i - 1]! + Math.hypot(outline.x[i]! - outline.x[i - 1]!, outline.y[i]! - outline.y[i - 1]!));
  const total =
    cum[n - 1]! + Math.hypot(outline.x[0]! - outline.x[n - 1]!, outline.y[0]! - outline.y[n - 1]!);
  if (!(total > 0)) return undefined;
  const fit = fitCircuit(
    { f: cum.map((d) => d / total), x: outline.x.slice(0, n), y: outline.y.slice(0, n) },
    gx,
    gy,
  );
  if (!fit) return undefined;
  const [a, b, c, d, e, f] = fit.transform;
  return {
    origin,
    // Feed units to metres.
    transform: [a / 10, b / 10, e / 10, c / 10, d / 10, f / 10],
    rms: fit.rms / 10,
    source: geo.id,
  } satisfies CircuitGeo;
}

const fitted = new Map<string, CircuitGeo | null>();

/** Where this circuit's outline is on Earth; remembered per outline. */
export function circuitGeo(circuit: {
  circuitKey: number;
  circuitName?: string;
  x: readonly number[];
  y: readonly number[];
}): CircuitGeo | undefined {
  const id = `${circuit.circuitKey}:${circuit.x.length}:${circuit.x[0]}:${circuit.y[0]}`;
  if (!fitted.has(id)) {
    const geo = findGeoCircuit(circuit.circuitKey, circuit.circuitName);
    fitted.set(id, (geo && fitGeo(circuit, geo)) ?? null);
  }
  return fitted.get(id) ?? undefined;
}
