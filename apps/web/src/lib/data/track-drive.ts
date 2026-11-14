// A lap of a circuit's centreline ([longitude, latitude], in lap order) for the schedule's map:
// where a car going round it is after some metres, which way it points, and the stretch it just
// drove, for its trail.

const EARTH = 6_371_008.8;
const RAD = Math.PI / 180;

export interface TrackLap {
  /** The centreline, closed: the last point is the first again. */
  points: [number, number][];
  /** Metres from the start to each point. */
  at: number[];
  /** Metres in a lap. */
  length: number;
}

/** Metres between two points close together. */
function metres(a: [number, number], b: [number, number]): number {
  const k = Math.cos(((a[1] + b[1]) / 2) * RAD);
  return Math.hypot((b[0] - a[0]) * k, b[1] - a[1]) * RAD * EARTH;
}

/** The lap round a centreline; undefined for fewer than two points or none to drive. */
export function trackLap(path: readonly [number, number][] | undefined): TrackLap | undefined {
  if (!path || path.length < 2) return undefined;
  const points = [...path];
  const first = points[0]!;
  const last = points.at(-1)!;
  if (first[0] !== last[0] || first[1] !== last[1]) points.push(first);
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + metres(points[i - 1]!, points[i]!));
  const length = at.at(-1)!;
  return length > 0 ? { points, at, length } : undefined;
}

const wrap = (lap: TrackLap, d: number) => ((d % lap.length) + lap.length) % lap.length;

/** The segment `d` metres into the lap falls on: the index of its start and how far along it is. */
function segment(lap: TrackLap, d: number): [number, number] {
  const m = wrap(lap, d);
  let lo = 0;
  let hi = lap.at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lap.at[mid]! <= m) lo = mid;
    else hi = mid;
  }
  const span = lap.at[hi]! - lap.at[lo]!;
  return [lo, span > 0 ? (m - lap.at[lo]!) / span : 0];
}

/** Where the car is `d` metres into the lap (any number of laps on, or back). */
export function pointAt(lap: TrackLap, d: number): [number, number] {
  const [i, f] = segment(lap, d);
  const a = lap.points[i]!;
  const b = lap.points[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** The compass bearing (degrees clockwise from north) from `d` metres into the lap to `ahead` on. */
export function headingAt(lap: TrackLap, d: number, ahead = 40): number {
  const a = pointAt(lap, d);
  const b = pointAt(lap, d + ahead);
  const k = Math.cos(((a[1] + b[1]) / 2) * RAD);
  return Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) / RAD;
}

/** The stretch from `back` metres behind `d` up to `d`, in driving order, for the car's trail. */
export function stretch(lap: TrackLap, d: number, back: number): [number, number][] {
  const from = d - Math.min(back, lap.length);
  const out: [number, number][] = [pointAt(lap, from)];
  const [i0] = segment(lap, from);
  const [i1] = segment(lap, d);
  // The points in between, round past the finish where the stretch crosses it.
  const n = lap.points.length - 1;
  let count = (i1 - i0 + n) % n;
  if (count === 0 && wrap(lap, from) > wrap(lap, d)) count = n;
  for (let k = 1; k <= count; k++) out.push(lap.points[(i0 + k) % n]!);
  out.push(pointAt(lap, d));
  return out;
}

/** Turns `from` towards `to` (both compass bearings) by `share` of the shorter way round. */
export function turnTowards(from: number, to: number, share: number): number {
  const diff = ((((to - from) % 360) + 540) % 360) - 180;
  return from + diff * share;
}
