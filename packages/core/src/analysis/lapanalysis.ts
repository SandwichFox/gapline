// Lap time analysis of a session: which laps to compare, their spread per driver, the fastest laps,
// and qualifying session progression (Q1 -> Q2 -> Q3) with sector bests.

import type { SessionLaps } from '../protocol/api';
import type { LapRecord } from '../state/state';
import { trackStatusSeverity } from '../state/state';
import { parseLapTime } from '../state/time';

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

export interface QualiPartStat {
  part: 1 | 2 | 3;
  fastest?: { num: string; tla: string; color: string; ms: number };
  advance?: number;
  cutoff?: { num: string; tla: string; color: string; position: number; ms: number };
  firstOut?: { num: string; tla: string; color: string; position: number; ms: number; gapMs: number };
}

export interface QualiProgressionRow {
  num: string;
  tla: string;
  name: string;
  team: string;
  color: string;
  position?: number;
  parts: [number | undefined, number | undefined, number | undefined];
  knockedOutIn?: 1 | 2;
  /** Gap to pole (in Q3) or to the cut-off of the part where the driver was eliminated (ms). */
  gapMs?: number;
  sectors: [number | undefined, number | undefined, number | undefined];
  idealMs?: number;
  bestMs?: number;
  gainMs?: number;
}

export interface QualiProgression {
  parts: QualiPartStat[];
  rows: QualiProgressionRow[];
  bestSectors: [number | undefined, number | undefined, number | undefined];
  bestIdealMs?: number;
}

function driverBestSectors(
  given: readonly (number | undefined)[] | undefined,
  laps: readonly LapRecord[],
): [number | undefined, number | undefined, number | undefined] {
  const out: [number | undefined, number | undefined, number | undefined] = [
    given?.[0],
    given?.[1],
    given?.[2],
  ];
  if (out[0] !== undefined && out[1] !== undefined && out[2] !== undefined) return out;
  for (const l of laps) {
    for (const i of [0, 1, 2] as const) {
      const v = l.sectors[i];
      if (v !== undefined && (out[i] === undefined || v < out[i]!)) out[i] = v;
    }
  }
  return out;
}

/**
 * Qualifying progression (Q1 -> Q2 -> Q3) with cut-off margins, best sectors and ideal laps.
 * Returns undefined when the session has no qualifying part times.
 */
export function qualiProgression(data: SessionLaps): QualiProgression | undefined {
  const ordered = [...data.drivers].sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  if (!ordered.some((d) => d.qualiTimes?.some(Boolean))) return undefined;

  const q2Cut = data.noEntries?.[1] ?? ordered.filter((d) => Boolean(d.qualiTimes?.[1])).length;
  const q3Cut = data.noEntries?.[2] ?? ordered.filter((d) => Boolean(d.qualiTimes?.[2])).length;

  const parts: QualiPartStat[] = [];
  for (const p of [1, 2, 3] as const) {
    const idx = p - 1;
    const inPart = ordered
      .map((d) => ({ d, ms: parseLapTime(d.qualiTimes?.[idx]) }))
      .filter((x): x is { d: (typeof ordered)[number]; ms: number } => x.ms !== undefined)
      .sort((a, b) => a.ms - b.ms || (a.d.position ?? 99) - (b.d.position ?? 99));
    if (!inPart.length) continue;
    const top = inPart[0]!;
    const advance = p === 1 ? q2Cut : p === 2 ? q3Cut : undefined;
    const cut = advance && advance > 0 ? inPart[advance - 1] : undefined;
    const out = advance && advance > 0 ? inPart[advance] : undefined;
    parts.push({
      part: p,
      fastest: { num: top.d.num, tla: top.d.tla, color: top.d.color, ms: top.ms },
      advance: advance && advance > 0 ? advance : undefined,
      cutoff: cut
        ? { num: cut.d.num, tla: cut.d.tla, color: cut.d.color, position: advance!, ms: cut.ms }
        : undefined,
      firstOut:
        cut && out
          ? {
              num: out.d.num,
              tla: out.d.tla,
              color: out.d.color,
              position: advance! + 1,
              ms: out.ms,
              gapMs: out.ms - cut.ms,
            }
          : undefined,
    });
  }

  const q1CutMs = parts.find((p) => p.part === 1)?.cutoff?.ms;
  const q2CutMs = parts.find((p) => p.part === 2)?.cutoff?.ms;
  const poleMs = parts.find((p) => p.part === 3)?.fastest?.ms ?? parts[0]?.fastest?.ms;

  const bestSectors: [number | undefined, number | undefined, number | undefined] = [
    undefined,
    undefined,
    undefined,
  ];
  let bestIdealMs: number | undefined;

  const rows: QualiProgressionRow[] = ordered.map((d, idx) => {
    const pTimes: [number | undefined, number | undefined, number | undefined] = [
      parseLapTime(d.qualiTimes?.[0]),
      parseLapTime(d.qualiTimes?.[1]),
      parseLapTime(d.qualiTimes?.[2]),
    ];
    const pos = d.position ?? idx + 1;
    const knockedOutIn: 1 | 2 | undefined =
      q2Cut > 0 && pos > q2Cut ? 1 : q3Cut > 0 && pos > q3Cut ? 2 : undefined;
    const decidingMs =
      knockedOutIn === 1
        ? pTimes[0]
        : knockedOutIn === 2
          ? (pTimes[1] ?? pTimes[0])
          : (pTimes[2] ?? pTimes[1] ?? pTimes[0]);
    let gapMs: number | undefined;
    if (decidingMs !== undefined) {
      if (knockedOutIn === 1 && q1CutMs !== undefined && decidingMs >= q1CutMs) {
        gapMs = decidingMs - q1CutMs;
      } else if (knockedOutIn === 2 && q2CutMs !== undefined && decidingMs >= q2CutMs) {
        gapMs = decidingMs - q2CutMs;
      } else if (!knockedOutIn && idx > 0 && poleMs !== undefined && decidingMs >= poleMs) {
        gapMs = decidingMs - poleMs;
      }
    }

    const laps = data.laps[d.num] ?? [];
    const sectors = driverBestSectors(d.bestSectors, laps);
    for (const sIdx of [0, 1, 2] as const) {
      const sv = sectors[sIdx];
      if (sv !== undefined && (bestSectors[sIdx] === undefined || sv < bestSectors[sIdx]!)) {
        bestSectors[sIdx] = sv;
      }
    }
    const idealMs =
      sectors[0] !== undefined && sectors[1] !== undefined && sectors[2] !== undefined
        ? sectors[0] + sectors[1] + sectors[2]
        : undefined;
    if (idealMs !== undefined && (bestIdealMs === undefined || idealMs < bestIdealMs)) {
      bestIdealMs = idealMs;
    }
    const timedLapBest = laps.reduce<number | undefined>(
      (b, l) =>
        l.time !== undefined && !l.pitIn && !l.pitOut && (b === undefined || l.time < b) ? l.time : b,
      undefined,
    );
    const partBest = pTimes.reduce<number | undefined>(
      (b, t) => (t !== undefined && (b === undefined || t < b) ? t : b),
      undefined,
    );
    const bestMs =
      timedLapBest !== undefined && partBest !== undefined
        ? Math.min(timedLapBest, partBest)
        : (partBest ?? timedLapBest);
    const gainMs =
      bestMs !== undefined && idealMs !== undefined && bestMs >= idealMs ? bestMs - idealMs : undefined;

    return {
      num: d.num,
      tla: d.tla,
      name: d.name,
      team: d.team,
      color: d.color,
      position: d.position,
      parts: pTimes,
      knockedOutIn,
      gapMs,
      sectors,
      idealMs,
      bestMs,
      gainMs,
    };
  });

  return { parts, rows, bestSectors, bestIdealMs };
}
