// Where the cars may run with their wings open, and where that is earned. Up to 2025 the DRS:
// zones and detection points, read from the cars' own data (channel 45: 8 once a car is eligible
// at a detection point, 10–14 while its flap is open). From 2026 Straight Mode zones and the
// Overtake Mode's detection and activation points, which the feed does not carry: they come from
// a table of what has been published per circuit (see PUBLISHED_2026).
//
// Places on the lap are fractions of it from the start/finish line, along the circuit's outline.

import type { CarSample, PosSample } from './telemetry';

export interface TrackZones {
  /** DRS (to 2025) or the 2026 active aero (Straight Mode, Overtake Mode). */
  kind: 'drs' | 'aero2026';
  /** Zones as [from, to], fractions of the lap from the line (to < from: across the line). */
  zones: [number, number][];
  /** Detection points. */
  detection: number[];
  /** Where the Overtake Mode may be used from (2026). */
  activation: number[];
  /** Read from the cars' data, or taken from what was published (places approximate). */
  source: 'telemetry' | 'published';
  /** For published ones: where from. */
  note?: string;
}

/** What of a circuit the zones need: its outline, corners and where the line is. */
export interface ZoneCircuit {
  x: readonly number[];
  y: readonly number[];
  corners: readonly { number: number; letter?: string; trackPosition: { x: number; y: number } }[];
  marshalSectors: readonly { length: number; trackPosition: { x: number; y: number } }[];
}

/** An outline measured along: each point's distance from the first, the lap, and the line's index. */
export interface Measured {
  x: readonly number[];
  y: readonly number[];
  cum: number[];
  total: number;
  line: number;
}

export function measure(c: Pick<ZoneCircuit, 'x' | 'y' | 'marshalSectors'>): Measured {
  const cum = [0];
  for (let i = 1; i < c.x.length; i++)
    cum.push(cum[i - 1]! + Math.hypot(c.x[i]! - c.x[i - 1]!, c.y[i]! - c.y[i - 1]!));
  const n = c.x.length;
  const total = cum[n - 1]! + Math.hypot(c.x[0]! - c.x[n - 1]!, c.y[0]! - c.y[n - 1]!);
  // The first marshal sector starts at the line.
  const lineAt = c.marshalSectors.find((m) => m.length === 0)?.trackPosition;
  const line = lineAt ? nearestIndex(c.x, c.y, lineAt.x, lineAt.y) : 0;
  return { x: c.x, y: c.y, cum, total, line };
}

export function nearestIndex(
  xs: readonly number[],
  ys: readonly number[],
  x: number,
  y: number,
  hint?: number,
  window = 0,
): number {
  let best = 0;
  let bestD = Infinity;
  const n = xs.length;
  const range = hint !== undefined && window > 0 ? 2 * window + 1 : n;
  const start = hint !== undefined && window > 0 ? hint - window : 0;
  for (let k = 0; k < range; k++) {
    const i = (((start + k) % n) + n) % n;
    const d = (xs[i]! - x) ** 2 + (ys[i]! - y) ** 2;
    if (d < bestD) [best, bestD] = [i, d];
  }
  return best;
}

/** An outline point's place on the lap. */
export function fractionOf(m: Measured, index: number): number {
  return ((((m.cum[index]! - m.cum[m.line]!) % m.total) + m.total) % m.total) / m.total;
}

/** The outline point at a place on the lap. */
export function indexAt(m: Measured, fraction: number): number {
  const target = (m.cum[m.line]! + (((fraction % 1) + 1) % 1) * m.total) % m.total;
  let lo = 0;
  let hi = m.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (m.cum[mid]! <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Bins along the lap: coarser than the outline's points (some 800), so that every bin is hit. */
const BINS = 250;
/** A bin is in a zone when this share of the most-opened bin's samples had the flap open there. */
const OPEN_SHARE = 0.15;
/** Zones shorter than this part of the lap are noise (a flap opened late or closed early). */
const MIN_ZONE = 0.01;
/** Detections closer than this (part of the lap) are one point; a point needs this share of them. */
const DETECTION_GAP = 0.01;
const DETECTION_SHARE = 0.05;

/**
 * DRS zones and detection points from the cars' data: where flaps were open, and where cars
 * became eligible. Positions are matched to car samples by time (within half a second).
 */
export function drsZonesFromTelemetry(
  car: ReadonlyMap<string, readonly CarSample[]>,
  pos: ReadonlyMap<string, readonly PosSample[]>,
  circuit: Pick<ZoneCircuit, 'x' | 'y' | 'marshalSectors'>,
): TrackZones | undefined {
  const m = measure(circuit);
  const open = new Array<number>(BINS).fill(0);
  const detections: number[] = [];
  for (const [num, samples] of car) {
    const track = pos.get(num);
    if (!track?.length) continue;
    let j = 0;
    let hint: number | undefined;
    let prev: { t: number; drs: number } | undefined;
    for (const s of samples) {
      const [t, , , , , , drs] = s;
      while (j + 1 < track.length && track[j + 1]![0] <= t) j++;
      const p =
        Math.abs(track[j]![0] - t) <= Math.abs((track[j + 1]?.[0] ?? Infinity) - t)
          ? track[j]!
          : track[j + 1]!;
      if (Math.abs(p[0] - t) > 500 || (p[1] === 0 && p[2] === 0)) {
        prev = undefined;
        continue;
      }
      // Near where the car was: a full search only to begin with or after losing it.
      let i = nearestIndex(m.x, m.y, p[1], p[2], hint, 40);
      if (hint === undefined || (m.x[i]! - p[1]) ** 2 + (m.y[i]! - p[2]) ** 2 > 300 ** 2)
        i = nearestIndex(m.x, m.y, p[1], p[2]);
      hint = i;
      const f = fractionOf(m, i);
      if (drs >= 10) open[Math.min(BINS - 1, Math.floor(f * BINS))]!++;
      if (drs === 8 && prev && prev.drs < 8 && t - prev.t < 1500) detections.push(f);
      prev = { t, drs };
    }
  }
  const peak = Math.max(...open);
  if (peak < 20) return undefined;

  // Runs of bins with the flaps open, round the line too, a bin missed between two not breaking one.
  const hot = open.map((n) => n >= peak * OPEN_SHARE);
  const on = hot.map((v, b) => v || (hot[(b + BINS - 1) % BINS]! && hot[(b + 1) % BINS]!));
  const zones: [number, number][] = [];
  const startAt = on.findIndex((v) => !v);
  if (startAt < 0) return undefined;
  let from: number | undefined;
  for (let k = 1; k <= BINS; k++) {
    const b = (startAt + k) % BINS;
    if (on[b] && from === undefined) from = b;
    if (!on[b] && from !== undefined) {
      const len = (b - from + BINS) % BINS;
      if (len / BINS >= MIN_ZONE) zones.push([from / BINS, b / BINS]);
      from = undefined;
    }
  }
  zones.sort((a, b) => a[0] - b[0]);

  // Detections in clusters along the lap (one round the line joins the first).
  const sorted = [...detections].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const f of sorted) {
    const last = groups[groups.length - 1];
    if (last && f - last[last.length - 1]! < DETECTION_GAP) last.push(f);
    else groups.push([f]);
  }
  if (groups.length > 1) {
    const first = groups[0]!;
    const last = groups[groups.length - 1]!;
    if (first[0]! + 1 - last[last.length - 1]! < DETECTION_GAP) {
      groups[0] = [...last.map((f) => f - 1), ...first];
      groups.pop();
    }
  }
  const detection = groups
    .filter((g) => g.length >= Math.max(3, sorted.length * DETECTION_SHARE))
    .map((g) => (g[Math.floor(g.length / 2)]! + 1) % 1)
    .sort((a, b) => a - b);

  return { kind: 'drs', zones, detection, activation: [], source: 'telemetry' };
}

/** A place by a corner: metres after it (or before, negative). */
export interface CornerRef {
  corner: string;
  m: number;
}

export interface Published2026 {
  /** F1's circuit keys, and short names for the circuits new this year. */
  keys: number[];
  names?: string[];
  /** Straight Mode zones, from a place after one corner to one before the next. */
  straight: { from: CornerRef; to: CornerRef }[];
  detection?: CornerRef[];
  activation?: CornerRef[];
  /** Where it was published, and what of it is missing. */
  note: string;
}

// The straights as reported for each round, by the corners they run between. The FIA's own maps
// give each zone's start and end in metres, which reports rarely repeat: zones begin 60 m after
// the corner before and end 100 m before the next unless a report says otherwise, so their ends
// are approximate. Overtake points by what the reports say ("just after Turn 13": 40 m).
const AFTER = 60;
const BEFORE = -100;
const z = (a: string, b: string, from = AFTER, to = BEFORE) => ({
  from: { corner: a, m: from },
  to: { corner: b, m: to },
});
const at = (corner: string, m: number): CornerRef => ({ corner, m });

export const PUBLISHED_2026: Published2026[] = [
  {
    keys: [10],
    names: ['Melbourne'],
    straight: [z('14', '1'), z('2', '3'), z('5', '6'), z('8', '9'), z('10', '11')],
    detection: [at('13', 40)],
    activation: [at('14', 10)],
    note: 'Australian GP: FIA via Pitpass, PlanetF1, F1.com circuit guide',
  },
  {
    keys: [49],
    names: ['Shanghai'],
    straight: [z('16', '1'), z('13', '14'), z('4', '6'), z('10', '11')],
    note: 'Chinese GP: Alpine preview; Overtake points not reported',
  },
  {
    keys: [46],
    names: ['Suzuka'],
    straight: [z('18', '1'), z('14', '15')],
    note: 'Japanese GP: F1.com circuit guide; Overtake points not reported',
  },
  {
    keys: [151],
    names: ['Miami'],
    straight: [z('19', '1'), z('8', '11'), z('16', '17')],
    note: 'Miami GP: F1.com preview; Overtake points not reported',
  },
  {
    keys: [22],
    names: ['Monte Carlo', 'Monaco'],
    straight: [],
    note: 'Monaco GP: no Straight Mode zones (FIA); Overtake points reported inconsistently',
  },
  {
    keys: [15],
    names: ['Catalunya', 'Barcelona'],
    straight: [z('14', '1'), z('3', '4'), z('5', '7'), z('9', '10')],
    detection: [at('13', 0)],
    activation: [at('14', -30)],
    note: 'Barcelona-Catalunya GP: F1.com circuit guide, FIA power unit document',
  },
  {
    keys: [2],
    names: ['Silverstone'],
    straight: [z('18', '1'), z('5', '6'), z('7', '9'), z('14', '15')],
    detection: [at('17', 40)],
    activation: [at('18', -30)],
    note: 'British GP: F1.com circuit guide',
  },
  {
    keys: [7],
    names: ['Spa-Francorchamps'],
    straight: [z('19', '1'), z('1', '2', 60, -60)],
    note: 'Belgian GP: PlanetF1 (2 of the 5 zones reported); Overtake on the start/finish straight',
  },
  {
    keys: [4],
    names: ['Hungaroring'],
    straight: [z('14', '1'), z('1', '2'), z('3', '4'), z('11', '12')],
    detection: [at('14', -40)],
    activation: [at('14', 40)],
    note: 'Hungarian GP: F1.com circuit guide, PlanetF1',
  },
  {
    keys: [55],
    names: ['Zandvoort'],
    straight: [z('14', '1'), z('10', '11')],
    detection: [at('13', -30)],
    activation: [at('13', 80)],
    note: 'Dutch GP: F1.com circuit guide (no Straight Mode on the banking)',
  },
  {
    keys: [39],
    names: ['Monza'],
    straight: [z('11', '1'), z('3', '4'), z('7', '8'), z('10', '11')],
    detection: [at('11', -50)],
    activation: [at('11', 40)],
    note: 'Italian GP: FIA via PlanetF1, GPFans, F1.com circuit guide',
  },
  {
    keys: [],
    names: ['Madring', 'Madrid'],
    straight: [z('22', '1'), z('3', '4')],
    detection: [at('22', -40)],
    activation: [at('22', 40)],
    note: 'Spanish GP (Madring): FIA via PlanetF1, F1.com circuit guide',
  },
  {
    keys: [144],
    names: ['Baku'],
    straight: [z('19', '1', 30)],
    note: 'Azerbaijan GP: FIA via PlanetF1 (1 of the 2 zones reported); Overtake points not reported',
  },
  {
    keys: [61],
    names: ['Singapore'],
    straight: [z('9', '10', 70), z('13', '14', 115), z('15', '16', 50)],
    detection: [at('16', 50)],
    activation: [at('17', 20)],
    note: 'Singapore GP: FIA via PlanetF1 (3 of the 5 zones reported)',
  },
  {
    keys: [9],
    names: ['Austin'],
    straight: [z('11', '12'), z('20', '1')],
    detection: [at('20', 30)],
    activation: [at('20', 120)],
    note: 'United States GP: FIA via PlanetF1, F1.com circuit guide',
  },
];

export function published2026(key?: number, name?: string): Published2026 | undefined {
  const n = name?.toLowerCase();
  return (
    PUBLISHED_2026.find((p) => key !== undefined && p.keys.includes(key)) ??
    (n ? PUBLISHED_2026.find((p) => p.names?.some((x) => x.toLowerCase() === n)) : undefined)
  );
}

/**
 * A published table placed on a circuit: corners found on its outline, metres along it (the
 * outline is in tenths of a metre, as the car positions). Places by corners it lacks are left out.
 */
export function resolvePublished(p: Published2026, c: ZoneCircuit): TrackZones {
  const m = measure(c);
  const place = (ref: CornerRef): number | undefined => {
    const corner = c.corners.find((k) => `${k.number}${k.letter ?? ''}` === ref.corner);
    if (!corner) return undefined;
    const i = nearestIndex(c.x, c.y, corner.trackPosition.x, corner.trackPosition.y);
    return (fractionOf(m, i) + (ref.m * 10) / m.total + 1) % 1;
  };
  const zones = p.straight
    .map(({ from, to }) => [place(from), place(to)] as const)
    .filter((zz): zz is readonly [number, number] => zz[0] !== undefined && zz[1] !== undefined)
    .map(([a, b]) => [a, b] as [number, number]);
  const points = (refs?: CornerRef[]) => (refs ?? []).map(place).filter((f): f is number => f !== undefined);
  return {
    kind: 'aero2026',
    zones,
    detection: points(p.detection),
    activation: points(p.activation),
    source: 'published',
    note: p.note,
  };
}
