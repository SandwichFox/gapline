// Compact telemetry representation. The feed's CarData/Position payloads are verbose and arrive at
// several Hz for every car, so they are converted into per-driver sample tuples on ingest and kept
// out of the topic state.

import { parseUtc } from './time';

/** [t, rpm, speed km/h, gear, throttle %, brake, drs] */
export type CarSample = [number, number, number, number, number, number, number];
/** [t, x, y, z] in the track's coordinate system (1/10 m). */
export type PosSample = [number, number, number, number];

export type CarBatch = Record<string, CarSample[]>;
export type PosBatch = Record<string, PosSample[]>;

export const CAR = { t: 0, rpm: 1, speed: 2, gear: 3, throttle: 4, brake: 5, drs: 6 } as const;

/** DRS channel: 8 = eligible (within 1 s at detection), 10/12/14 = flap open. */
export function drsState(value: number | undefined): 'off' | 'eligible' | 'open' {
  if (value === undefined) return 'off';
  if (value >= 10) return 'open';
  if (value === 8) return 'eligible';
  return 'off';
}

interface RawCarData {
  Entries?: { Utc?: string; Cars?: Record<string, { Channels?: Record<string, number> }> }[];
}

interface RawPosition {
  Position?: {
    Timestamp?: string;
    Entries?: Record<string, { Status?: string; X?: number; Y?: number; Z?: number }>;
  }[];
}

/** Decoded `CarData.z` payload → per-driver samples. */
export function carDataToBatch(raw: unknown): CarBatch {
  const out: CarBatch = {};
  for (const entry of (raw as RawCarData)?.Entries ?? []) {
    const t = parseUtc(entry.Utc);
    if (t === undefined || !entry.Cars) continue;
    for (const [drv, car] of Object.entries(entry.Cars)) {
      const c = car.Channels ?? {};
      (out[drv] ??= []).push([
        t,
        c['0'] ?? 0,
        c['2'] ?? 0,
        c['3'] ?? 0,
        c['4'] ?? 0,
        c['5'] ?? 0,
        c['45'] ?? 0,
      ]);
    }
  }
  return out;
}

/** Decoded `Position.z` payload → per-driver samples. */
export function positionToBatch(raw: unknown): PosBatch {
  const out: PosBatch = {};
  for (const frame of (raw as RawPosition)?.Position ?? []) {
    const t = parseUtc(frame.Timestamp);
    if (t === undefined || !frame.Entries) continue;
    for (const [drv, p] of Object.entries(frame.Entries)) {
      if (p.X === undefined || p.Y === undefined) continue;
      (out[drv] ??= []).push([t, p.X, p.Y, p.Z ?? 0]);
    }
  }
  return out;
}

/** Index of the first sample with time > t (samples sorted by time). */
export function upperBound<T extends readonly number[]>(samples: readonly T[], t: number): number {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((samples[mid]![0] as number) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The newest car sample at or before t, unless it is older than `maxAgeMs` (car stopped sending). */
export function latestCarAt(
  samples: readonly CarSample[] | undefined,
  t: number,
  maxAgeMs = 3000,
): CarSample | undefined {
  if (!samples?.length) return undefined;
  const s = samples[upperBound(samples, t) - 1];
  return s && t - s[0] <= maxAgeMs ? s : undefined;
}

/**
 * A smooth position at time t: a curve through the samples whose speed changes gradually from one
 * stretch between samples to the next (a cubic Hermite spline with Catmull-Rom tangents over the
 * samples' own times), where linear interpolation turns at every sample and jumps in speed. Feed
 * positions come a few times a second at uneven intervals, so cars drawn linearly visibly jerk.
 * Holds the nearest sample outside the range, and is linear next to a gap of more than `maxGapMs`.
 */
export function interpolatePosSmooth(
  samples: readonly PosSample[],
  t: number,
  maxGapMs = 2000,
): { x: number; y: number; z: number } | undefined {
  if (samples.length === 0) return undefined;
  const i = upperBound(samples, t);
  const b = samples[i];
  const a = samples[i - 1];
  if (!a) return { x: b![1], y: b![2], z: b![3] };
  if (!b) return { x: a[1], y: a[2], z: a[3] };
  const h = b[0] - a[0];
  if (!(h > 0)) return { x: a[1], y: a[2], z: a[3] };
  const u = (t - a[0]) / h;
  // Velocity (units/ms) at a sample: from its neighbours, one-sided at an end or across a gap.
  const near = (s: PosSample | undefined, ref: PosSample) =>
    s && Math.abs(s[0] - ref[0]) <= maxGapMs && s[0] !== ref[0] ? s : undefined;
  const before = near(samples[i - 2], a);
  const after = near(samples[i + 1], b);
  if (h > maxGapMs) return interpolatePos(samples, t);
  const velocity = (k: 1 | 2 | 3, prev: PosSample, next: PosSample) =>
    (next[k] - prev[k]) / (next[0] - prev[0]);
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
  const h10 = u ** 3 - 2 * u ** 2 + u;
  const h01 = -2 * u ** 3 + 3 * u ** 2;
  const h11 = u ** 3 - u ** 2;
  const at = (k: 1 | 2 | 3) => {
    const ma = velocity(k, before ?? a, b);
    const mb = velocity(k, a, after ?? b);
    return h00 * a[k] + h10 * h * ma + h01 * b[k] + h11 * h * mb;
  };
  return { x: at(1), y: at(2), z: at(3) };
}

/** Linear interpolation of a position at time t; holds the nearest sample outside the range. */
export function interpolatePos(
  samples: readonly PosSample[],
  t: number,
): { x: number; y: number; z: number } | undefined {
  if (samples.length === 0) return undefined;
  const i = upperBound(samples, t);
  const b = samples[i];
  const a = samples[i - 1];
  if (!a) return { x: b![1], y: b![2], z: b![3] };
  if (!b) return { x: a[1], y: a[2], z: a[3] };
  const span = b[0] - a[0];
  const f = span > 0 ? (t - a[0]) / span : 0;
  return { x: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, z: a[3] + (b[3] - a[3]) * f };
}
