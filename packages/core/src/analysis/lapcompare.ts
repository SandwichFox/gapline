// Comparing two laps by distance: speed, throttle, brake and gear traces on a common distance grid,
// the running time difference, and where on the lap each car gains.

import type { F1State } from '../state/state';
import { CAR, interpolatePos, upperBound, type CarSample, type PosSample } from '../state/telemetry';

export interface LapWindow {
  lap: number;
  /** Start and end on the F1 clock (ms). */
  start: number;
  end: number;
  /** Official lap time, when the feed gave one (ms). */
  timeMs?: number;
}

/**
 * The time window of a completed lap. The lap ends when the feed reports the line crossing; with an
 * official lap time the start is placed exactly that long before, so every window has the lap's
 * true length and all laps share the same small reporting offset.
 */
export function lapWindow(state: F1State, num: string, lap: number): LapWindow | undefined {
  const laps = state.derived.laps[num] ?? [];
  const rec = laps.find((l) => l.lap === lap);
  if (!rec) return undefined;
  if (rec.time !== undefined) return { lap, start: rec.t - rec.time, end: rec.t, timeMs: rec.time };
  const start =
    laps.find((l) => l.lap === lap - 1)?.t ??
    (lap === 1 ? state.derived.sessionStatusLog.find((s) => s.status === 'Started')?.t : undefined);
  return start !== undefined && start < rec.t ? { lap, start, end: rec.t } : undefined;
}

export interface TracePoint {
  /** Time since the start of the lap (ms). */
  t: number;
  /** Distance since the start of the lap (m). */
  d: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  rpm: number;
  drs: number;
  x?: number;
  y?: number;
  /** Height in the track's coordinate system (1/10 m). */
  z?: number;
}

export interface LapTrace {
  points: TracePoint[];
  lengthM: number;
  durationMs: number;
}

function carAt(car: CarSample[], t: number): CarSample | undefined {
  const i = upperBound(car, t);
  const a = car[i - 1];
  const b = car[i];
  if (!a) return b ? ([t, ...b.slice(1)] as CarSample) : undefined;
  if (!b) return [t, ...a.slice(1)] as CarSample;
  const f = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
  const lerp = (k: number) => a[k]! + (b[k]! - a[k]!) * f;
  const near = f < 0.5 ? a : b;
  return [
    t,
    lerp(CAR.rpm),
    lerp(CAR.speed),
    near[CAR.gear],
    lerp(CAR.throttle),
    near[CAR.brake],
    near[CAR.drs],
  ];
}

/** Telemetry of one lap with the distance covered, integrated from the speed channel. */
export function lapTrace(
  win: { start: number; end: number },
  car: CarSample[],
  pos: PosSample[] = [],
): LapTrace | undefined {
  const inside = car.filter((s) => s[0] > win.start && s[0] < win.end);
  if (inside.length < 10) return undefined;
  const first = carAt(car, win.start)!;
  const last = carAt(car, win.end)!;
  const points: TracePoint[] = [];
  let d = 0;
  let prev: CarSample | undefined;
  for (const s of [first, ...inside, last]) {
    if (prev) d += ((prev[CAR.speed] + s[CAR.speed]) / 2 / 3.6) * ((s[0] - prev[0]) / 1000);
    const p = pos.length ? interpolatePos(pos, s[0]) : undefined;
    points.push({
      t: s[0] - win.start,
      d,
      speed: s[CAR.speed],
      throttle: s[CAR.throttle],
      brake: s[CAR.brake],
      gear: s[CAR.gear],
      rpm: s[CAR.rpm],
      drs: s[CAR.drs],
      x: p?.x,
      y: p?.y,
      z: p?.z,
    });
    prev = s;
  }
  return { points, lengthM: d, durationMs: win.end - win.start };
}

/** A trace point at a fraction of the lap distance (0–1). */
function sampleAt(trace: LapTrace, frac: number): TracePoint {
  const target = frac * trace.lengthM;
  const pts = trace.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]!.d < target) lo = mid + 1;
    else hi = mid;
  }
  const b = pts[lo]!;
  const a = pts[Math.max(0, lo - 1)]!;
  const f = b.d > a.d ? (target - a.d) / (b.d - a.d) : 0;
  const lerp = (x: number, y: number) => x + (y - x) * f;
  const near = f < 0.5 ? a : b;
  return {
    t: lerp(a.t, b.t),
    d: target,
    speed: lerp(a.speed, b.speed),
    throttle: lerp(a.throttle, b.throttle),
    brake: near.brake,
    gear: near.gear,
    rpm: lerp(a.rpm, b.rpm),
    drs: near.drs,
    x: a.x !== undefined && b.x !== undefined ? lerp(a.x, b.x) : undefined,
    y: a.y !== undefined && b.y !== undefined ? lerp(a.y, b.y) : undefined,
    z: a.z !== undefined && b.z !== undefined ? lerp(a.z, b.z) : undefined,
  };
}

export interface ComparePoint {
  /** Distance on the common grid (m). */
  d: number;
  a: TracePoint;
  b: TracePoint;
  /** Time of B minus time of A at this distance (ms); positive means A is ahead. */
  deltaMs: number;
}

export interface Zone {
  fromM: number;
  toM: number;
  /** Time won by the faster car in this stretch (ms, positive). */
  gainMs: number;
  /** Middle of the stretch on car A's line, for the map. */
  x?: number;
  y?: number;
}

export interface LapComparison {
  lengthM: number;
  points: ComparePoint[];
  /** Stretches of `segmentM` with the car that was faster through each ('even' below 5 ms). */
  segments: (Zone & { faster: 'a' | 'b' | 'even' })[];
  /** The largest stretches where A, respectively B, gained time. */
  zonesA: Zone[];
  zonesB: Zone[];
}

/**
 * Both laps on a common distance grid. Each lap's distance is scaled to the average length, so small
 * differences in line and integration don't shift the traces against each other.
 */
/** Below this change of the delta over one segment, neither car is counted as faster (ms). */
const EVEN_MS = 5;

export function compareLaps(a: LapTrace, b: LapTrace, stepM = 5, segmentM = 25): LapComparison {
  const lengthM = (a.lengthM + b.lengthM) / 2;
  const points: ComparePoint[] = [];
  for (let d = 0; d < lengthM + stepM / 2; d += stepM) {
    const frac = Math.min(1, d / lengthM);
    const pa = sampleAt(a, frac);
    const pb = sampleAt(b, frac);
    points.push({ d: Math.min(d, lengthM), a: pa, b: pb, deltaMs: pb.t - pa.t });
  }

  const per = Math.max(1, Math.round(segmentM / stepM));
  const segments: LapComparison['segments'] = [];
  for (let i = 0; i + 1 < points.length; i += per) {
    const p0 = points[i]!;
    const p1 = points[Math.min(points.length - 1, i + per)]!;
    const mid = points[Math.min(points.length - 1, i + (per >> 1))]!;
    const change = p1.deltaMs - p0.deltaMs;
    segments.push({
      fromM: p0.d,
      toM: p1.d,
      gainMs: Math.abs(change),
      faster: Math.abs(change) < EVEN_MS ? 'even' : change > 0 ? 'a' : 'b',
      x: mid.a.x,
      y: mid.a.y,
    });
  }

  // Join neighbouring segments won by the same car into zones.
  const zones: (Zone & { faster: 'a' | 'b' | 'even' })[] = [];
  for (const s of segments) {
    const last = zones[zones.length - 1];
    if (last && last.faster === s.faster) {
      last.toM = s.toM;
      last.gainMs += s.gainMs;
    } else zones.push({ ...s });
  }
  for (const z of zones) {
    const mid = sampleAt(a, Math.min(1, (z.fromM + z.toM) / 2 / lengthM));
    z.x = mid.x;
    z.y = mid.y;
  }
  const top = (who: 'a' | 'b') =>
    zones
      .filter((z) => z.faster === who && z.gainMs >= 20)
      .sort((x, y) => y.gainMs - x.gainMs)
      .slice(0, 3)
      .map(({ faster: _, ...z }) => z);
  return { lengthM, points, segments, zonesA: top('a'), zonesB: top('b') };
}

export interface MultiComparison {
  lengthM: number;
  /** The common distance grid (m). */
  d: number[];
  laps: {
    points: TracePoint[];
    /** Time behind the reference lap at each distance (ms); negative means ahead. */
    deltaMs: number[];
  }[];
}

/** Any number of laps on a common distance grid, with each lap's time against the reference lap. */
export function compareLapsN(traces: LapTrace[], ref = 0, stepM = 5): MultiComparison {
  const lengthM = traces.reduce((sum, tr) => sum + tr.lengthM, 0) / Math.max(1, traces.length);
  const d: number[] = [];
  for (let x = 0; x < lengthM + stepM / 2; x += stepM) d.push(Math.min(x, lengthM));
  const sampled = traces.map((tr) => d.map((x) => sampleAt(tr, lengthM ? x / lengthM : 0)));
  const base = sampled[ref] ?? sampled[0] ?? [];
  return {
    lengthM,
    d,
    laps: sampled.map((points) => ({ points, deltaMs: points.map((p, i) => p.t - base[i]!.t) })),
  };
}

const G = 9.81;
const MAX_G = 6;
const clampG = (v: number) => Math.max(-MAX_G, Math.min(MAX_G, v));

/**
 * Longitudinal and lateral acceleration in g along evenly spaced points (`stepM` apart). Braking is
 * negative. Lateral g comes from the speed and the curvature of the driven line (unsigned), so it
 * needs positions. Positions come at about 4 Hz, one every 20 m or so at speed, so the curvature is
 * taken from the change in heading over some 40 m and smoothed; on real laps that gives peaks of
 * 4–5 g instead of spikes at every sample.
 */
export function accelerations(
  points: readonly TracePoint[],
  stepM: number,
): { gLong: number[]; gLat?: number[] } {
  const n = points.length;
  const k = (m: number) => Math.max(1, Math.round(m / stepM));
  const at = (i: number) => points[Math.max(0, Math.min(n - 1, i))]!;
  const v = (i: number) => at(i).speed / 3.6;
  const kl = k(15);
  const gLong = points.map((_, i) => {
    const lo = Math.max(0, i - kl);
    const hi = Math.min(n - 1, i + kl);
    if (hi === lo) return 0;
    return clampG((v(i) * (v(hi) - v(lo))) / ((hi - lo) * stepM) / G);
  });
  if (!points.every((p) => p.x !== undefined && p.y !== undefined)) return { gLong };
  const kh = k(30);
  const kc = k(20);
  const ks = k(20);
  const heading = points.map((_, i) => {
    const a = at(i - kh);
    const b = at(i + kh);
    return Math.atan2(b.y! - a.y!, b.x! - a.x!);
  });
  const raw = points.map((_, i) => {
    const hi = Math.min(n - 1, i + kc);
    const lo = Math.max(0, i - kc);
    let turn = heading[hi]! - heading[lo]!;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const curvature = hi > lo ? Math.abs(turn) / ((hi - lo) * stepM) : 0;
    return (v(i) ** 2 * curvature) / G;
  });
  const gLat = raw.map((_, i) => {
    const from = Math.max(0, i - ks);
    const to = Math.min(n - 1, i + ks);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += raw[j]!;
    return clampG(sum / (to - from + 1));
  });
  return { gLong, gLat };
}
