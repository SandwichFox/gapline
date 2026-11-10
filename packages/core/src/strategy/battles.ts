// On-track battles from intervals and their trend.

import type { DriverRow } from '../state/selectors';
import type { LapRecord } from '../state/state';
import { parseGap } from '../state/time';

export interface BattlePair {
  ahead: string;
  behind: string;
  intervalMs: number;
  /** Interval change per lap over the last laps (ms/lap; positive = the car behind is closing). */
  closingMsPerLap?: number;
  /** Laps until the car behind is within one second, if it keeps closing. */
  lapsToDrs?: number;
}

export interface Battle {
  /** Racing numbers in race order; two or more cars, each within the threshold of the one ahead. */
  cars: string[];
  pairs: BattlePair[];
}

export const DRS_MS = 1000;

/**
 * How fast `behind` closes on `ahead` (ms/lap, positive = closing), from the two cars' own line
 * crossing times over the last `window` laps that both drove without pitting.
 */
export function closingRate(
  ahead: LapRecord[] | undefined,
  behind: LapRecord[] | undefined,
  window = 3,
): number | undefined {
  const aheadT = new Map((ahead ?? []).filter((l) => !l.pitIn && !l.pitOut).map((l) => [l.lap, l.t]));
  const gaps = (behind ?? [])
    .filter((l) => !l.pitIn && !l.pitOut && aheadT.has(l.lap))
    .map((l) => ({ lap: l.lap, ms: l.t - aheadT.get(l.lap)! }));
  if (gaps.length < 2) return undefined;
  const last = gaps[gaps.length - 1]!;
  const first = gaps[Math.max(0, gaps.length - 1 - window)]!;
  // Only consecutive racing laps describe the current fight.
  if (last.lap - first.lap > window + 1) return undefined;
  return (first.ms - last.ms) / (last.lap - first.lap);
}

/** Pairs within `watchMs` and trains of cars within `trainMs` of each other. */
export function detectBattles(
  rows: DriverRow[],
  laps: Record<string, LapRecord[]>,
  trainMs = DRS_MS,
  watchMs = 3000,
) {
  const ordered = rows.filter((r) => !r.retired && !r.inPit && r.position !== undefined);
  const pairs: BattlePair[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const r = ordered[i]!;
    const iv = parseGap(r.interval);
    if (iv.kind !== 'time' || iv.ms > watchMs) continue;
    const rate = closingRate(laps[ordered[i - 1]!.num], laps[r.num]);
    pairs.push({
      ahead: ordered[i - 1]!.num,
      behind: r.num,
      intervalMs: iv.ms,
      closingMsPerLap: rate,
      lapsToDrs: iv.ms > DRS_MS && rate && rate > 0 ? Math.ceil((iv.ms - DRS_MS) / rate) : undefined,
    });
  }
  const battles: Battle[] = [];
  for (const p of pairs.filter((p) => p.intervalMs <= trainMs)) {
    const current = battles[battles.length - 1];
    if (current && current.cars[current.cars.length - 1] === p.ahead) {
      current.cars.push(p.behind);
      current.pairs.push(p);
    } else {
      battles.push({ cars: [p.ahead, p.behind], pairs: [p] });
    }
  }
  return { battles, pairs };
}
