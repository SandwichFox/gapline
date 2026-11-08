// A calendar's view of the circuit locations: which circuit a weekend is at (by where Jolpica puts
// it), its shape for drawing small, and the time zone its sessions are held in.

import data from './circuits.json' with { type: 'json' };
import { toMetres, type GeoCircuit } from './geo';

const CIRCUITS = data as GeoCircuit[];

/** How far (km) Jolpica's point may be from a circuit's middle and still be that circuit. */
const NEAR_KM = 10;

/** Each circuit's time zone, by the dataset's id. */
export const CIRCUIT_TIME_ZONES: Record<string, string> = {
  'au-1953': 'Australia/Melbourne',
  'bh-2002': 'Asia/Bahrain',
  'cn-2004': 'Asia/Shanghai',
  'es-1991': 'Europe/Madrid',
  'mc-1929': 'Europe/Monaco',
  'ca-1978': 'America/Toronto',
  'fr-1969': 'Europe/Paris',
  'at-1969': 'Europe/Vienna',
  'gb-1948': 'Europe/London',
  'de-1932': 'Europe/Berlin',
  'hu-1986': 'Europe/Budapest',
  'be-1925': 'Europe/Brussels',
  'it-1922': 'Europe/Rome',
  'sg-2008': 'Asia/Singapore',
  'ru-2014': 'Europe/Moscow',
  'jp-1962': 'Asia/Tokyo',
  'us-2012': 'America/Chicago',
  'mx-1962': 'America/Mexico_City',
  'br-1940': 'America/Sao_Paulo',
  'ae-2009': 'Asia/Dubai',
  'it-1953': 'Europe/Rome',
  'de-1927': 'Europe/Berlin',
  'pt-2008': 'Europe/Lisbon',
  'it-1914': 'Europe/Rome',
  'my-1999': 'Asia/Kuala_Lumpur',
  'tr-2005': 'Europe/Istanbul',
  'nl-1948': 'Europe/Amsterdam',
  'fr-1960': 'Europe/Paris',
  'pt-1972': 'Europe/Lisbon',
  'br-1977': 'America/Sao_Paulo',
  'sa-2021': 'Asia/Riyadh',
  'us-2022': 'America/New_York',
  'qa-2004': 'Asia/Qatar',
  'es-2026': 'Europe/Madrid',
  'az-2016': 'Asia/Baku',
  'us-2023': 'America/Los_Angeles',
  'us-1909': 'America/Indiana/Indianapolis',
  'ar-1952': 'America/Argentina/Buenos_Aires',
  'za-1961': 'Africa/Johannesburg',
  'us-1956': 'America/New_York',
};

const middle = (c: GeoCircuit): [number, number] => [
  c.line.reduce((s, p) => s + p[0], 0) / c.line.length,
  c.line.reduce((s, p) => s + p[1], 0) / c.line.length,
];

/** The circuit at this point, if one is within a few kilometres. */
export function geoCircuitAt(
  lat: number | undefined,
  lon: number | undefined,
  circuits: readonly GeoCircuit[] = CIRCUITS,
): GeoCircuit | undefined {
  if (lat === undefined || lon === undefined) return undefined;
  let best: GeoCircuit | undefined;
  let bestKm = NEAR_KM;
  for (const c of circuits) {
    if (!c.line.length) continue;
    const [e, n] = toMetres(middle(c), [lon, lat]);
    const km = Math.hypot(e, n) / 1000;
    if (km < bestKm) {
      best = c;
      bestKm = km;
    }
  }
  return best;
}

const outlines = new Map<string, [number, number][]>();

/** The circuit's centreline, north up, scaled to fit a 100 × 100 box (y down) and centred in it. */
export function circuitOutline(c: GeoCircuit): [number, number][] {
  const known = outlines.get(c.id);
  if (known) return known;
  const origin = middle(c);
  const m = c.line.map((p) => toMetres(origin, p));
  const xs = m.map((p) => p[0]);
  const ys = m.map((p) => -p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = 100 / Math.max(x1 - x0, y1 - y0, 1);
  const dx = (100 - (x1 - x0) * scale) / 2;
  const dy = (100 - (y1 - y0) * scale) / 2;
  const round = (v: number) => Math.round(v * 10) / 10;
  const out = xs.map((x, i): [number, number] => [
    round((x - x0) * scale + dx),
    round((ys[i]! - y0) * scale + dy),
  ]);
  outlines.set(c.id, out);
  return out;
}

/** The circuit's centreline as [longitude, latitude], to about a metre. */
export function circuitPath(c: GeoCircuit): [number, number][] {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  return c.line.map(([lon, lat]) => [round(lon), round(lat)]);
}
