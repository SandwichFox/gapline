// Pace and tyre degradation from completed laps.

import type { LapRecord } from '../state/state';
import { trackStatusSeverity } from '../state/state';

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export { median };

/** Laps representative of racing pace: no pit laps, no lap 1, no SC/VSC/red, within 107% of the median. */
export function cleanLaps(laps: LapRecord[]): (LapRecord & { time: number })[] {
  const candidates = laps.filter(
    (l): l is LapRecord & { time: number } =>
      l.time !== undefined && l.lap > 1 && !l.pitIn && !l.pitOut && trackStatusSeverity(l.trackStatus) < 3,
  );
  const m = median(candidates.map((l) => l.time));
  return m === undefined ? [] : candidates.filter((l) => l.time <= m * 1.07);
}

/** Median of the last `n` clean laps (ms). */
export function referencePace(laps: LapRecord[], n = 3): number | undefined {
  const clean = cleanLaps(laps);
  return median(clean.slice(-n).map((l) => l.time));
}

export interface Degradation {
  /** Lap time change per lap of tyre age (ms); includes the fuel effect. */
  slopeMs: number;
  /** Fitted lap time at the latest tyre age (ms). */
  currentMs: number;
  laps: number;
}

/** Least-squares fit of lap time against tyre age over clean laps of the current stint. */
export function fitDegradation(laps: LapRecord[]): Degradation | undefined {
  const clean = cleanLaps(laps);
  const last = clean[clean.length - 1];
  if (!last) return undefined;
  const stint = clean.filter(
    (l) => l.compound === last.compound && l.tyreAge !== undefined && l.lap > (lastPitLap(laps) ?? 0),
  );
  if (stint.length < 3) return undefined;
  const xs = stint.map((l) => l.tyreAge!);
  const ys = stint.map((l) => l.time);
  const { slope, mx, my } = linearFit(xs, ys);
  const clamped = Math.max(-200, Math.min(500, slope));
  const age = xs[xs.length - 1]!;
  return { slopeMs: clamped, currentMs: my + clamped * (age - mx), laps: xs.length };
}

/** Least-squares line through the points: slope and the means it passes through. */
export function linearFit(xs: number[], ys: number[]): { slope: number; mx: number; my: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return { slope: den > 0 ? num / den : 0, mx, my };
}

function lastPitLap(laps: LapRecord[]): number | undefined {
  for (let i = laps.length - 1; i >= 0; i--) if (laps[i]!.pitOut || laps[i]!.pitIn) return laps[i]!.lap;
  return undefined;
}

/** Default first-flying-lap advantage of fresh tyres over a worn set (ms). */
export const DEFAULT_FRESH_GAIN: Record<string, number> = {
  SOFT: 1300,
  MEDIUM: 1000,
  HARD: 750,
  INTERMEDIATE: 1000,
  WET: 1000,
};

/**
 * Fresh-tyre gain observed this session: for recent stops onto `compound`, the median difference
 * between the driver's last clean laps before the stop and the first clean laps after it.
 */
export function observedFreshGain(
  allLaps: Record<string, LapRecord[]>,
  compound: string,
  sinceLap = 0,
): number | undefined {
  const samples: number[] = [];
  for (const laps of Object.values(allLaps)) {
    for (let i = 0; i < laps.length; i++) {
      const out = laps[i]!;
      if (!out.pitOut || out.compound !== compound || out.lap < sinceLap) continue;
      const before = cleanLaps(laps.slice(Math.max(0, i - 6), i)).slice(-2);
      const after = cleanLaps(laps.slice(i + 1, i + 4)).slice(0, 2);
      if (before.length < 2 || after.length < 1) continue;
      samples.push(median(before.map((l) => l.time))! - median(after.map((l) => l.time))!);
    }
  }
  return samples.length ? median(samples) : undefined;
}
