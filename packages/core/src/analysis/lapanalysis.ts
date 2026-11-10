// Lap time analysis of a session: which laps to compare, their spread per driver, the fastest laps.

import type { LapRecord } from '../state/state';
import { trackStatusSeverity } from '../state/state';

export interface LapFilter {
  /** Keep in- and out-laps. */
  includePit?: boolean;
  /** Keep laps under SC, VSC or red flag. */
  includeNeutralised?: boolean;
  /** Drop laps slower than this multiple of the reference (e.g. 1.07). */
  cutoffRatio?: number;
  /** Reference for the cut-off (ms); the fastest of the laps given by default. */
  referenceMs?: number;
}

export type TimedLap = LapRecord & { time: number };

/** Timed laps that pass the filter. Lap 1 counts as a normal lap; it is slow only in a race. */
export function filterLaps(laps: readonly LapRecord[], f: LapFilter = {}): TimedLap[] {
  const timed = laps.filter(
    (l): l is TimedLap =>
      l.time !== undefined &&
      (f.includePit || (!l.pitIn && !l.pitOut)) &&
      (f.includeNeutralised || trackStatusSeverity(l.trackStatus) < 3),
  );
  if (!f.cutoffRatio) return timed;
  const ref = f.referenceMs ?? Math.min(...timed.map((l) => l.time));
  return timed.filter((l) => l.time <= ref * f.cutoffRatio!);
}

export interface BoxStats {
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  /** Whiskers reach the furthest values within 1.5 interquartile ranges; the rest are outliers. */
  whiskerLo: number;
  whiskerHi: number;
  outliers: number[];
  mean: number;
  stdev: number;
}

/** Quantile by linear interpolation between closest ranks (as spreadsheets and R's default do). */
function quantile(sorted: readonly number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo]! + (h - lo) * ((sorted[Math.min(lo + 1, sorted.length - 1)] ?? 0) - sorted[lo]!);
}

export function boxStats(values: readonly number[]): BoxStats | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = q3 - q1;
  const inside = s.filter((v) => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    n: s.length,
    min: s[0]!,
    q1,
    median: quantile(s, 0.5),
    q3,
    max: s[s.length - 1]!,
    whiskerLo: inside[0]!,
    whiskerHi: inside[inside.length - 1]!,
    outliers: s.filter((v) => v < inside[0]! || v > inside[inside.length - 1]!),
    mean,
    stdev: Math.sqrt(s.reduce((a, v) => a + (v - mean) ** 2, 0) / s.length),
  };
}

export interface FastLap {
  num: string;
  lap: number;
  ms: number;
}

/** The fastest laps of the session, at most one per driver unless `perDriver` is false. */
export function fastestLaps(
  laps: Readonly<Record<string, readonly LapRecord[]>>,
  n: number,
  perDriver = true,
): FastLap[] {
  const all: FastLap[] = [];
  for (const [num, list] of Object.entries(laps)) {
    const timed = filterLaps(list, { includeNeutralised: true }).map((l) => ({
      num,
      lap: l.lap,
      ms: l.time,
    }));
    if (perDriver) {
      const best = timed.reduce<FastLap | undefined>((b, l) => (!b || l.ms < b.ms ? l : b), undefined);
      if (best) all.push(best);
    } else all.push(...timed);
  }
  return all.sort((a, b) => a.ms - b.ms || a.lap - b.lap).slice(0, n);
}
