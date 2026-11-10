// Practice and qualifying analysis: race-pace long runs, theoretical best laps, and where the
// qualifying cut-off will end up once the laps in progress are done.

import { asList, at } from '../state/merge';
import type { F1State, LapRecord } from '../state/state';
import { linearFit, median } from '../strategy/pace';
import { parseLapTime } from '../state/time';

// --- Long runs -----------------------------------------------------------------------------------

export interface LongRun {
  num: string;
  compound?: string;
  /** Tyre age at the first counted lap. */
  startAge?: number;
  fromLap: number;
  toLap: number;
  /** Counted laps with their tyre age (or position in the run) and time. */
  laps: { age: number; lap: number; ms: number }[];
  avgMs: number;
  medianMs: number;
  /** Lap time change per lap; includes the fuel burned, so it can be negative (ms). */
  degMs: number;
}

/** Laps counted in a long run: at least this many after filtering. */
export const LONG_RUN_MIN_LAPS = 5;

/**
 * Race-pace runs of one driver: each stint without out- and in-laps, laps outside green flags, and
 * laps over 107 % of the stint median (cool-down and traffic laps). Stints with at least
 * `LONG_RUN_MIN_LAPS` laps left count.
 */
export function detectLongRuns(num: string, laps: LapRecord[]): LongRun[] {
  const stints: LapRecord[][] = [];
  let current: LapRecord[] = [];
  for (const l of laps) {
    if (l.pitOut && current.length) {
      stints.push(current);
      current = [];
    }
    current.push(l);
    if (l.pitIn) {
      stints.push(current);
      current = [];
    }
  }
  if (current.length) stints.push(current);

  const runs: LongRun[] = [];
  for (const stint of stints) {
    for (const kept of consistentRuns(stint)) {
      // Most laps of the stretch have to count: every other lap is a qualifying run, not a long run.
      const span = kept[kept.length - 1]!.lap - kept[0]!.lap + 1;
      if (kept.length < LONG_RUN_MIN_LAPS || kept.length < span * 0.8) continue;
      runs.push(toLongRun(num, kept));
    }
  }
  return runs;
}

/** Lap times in a run stay within this share of the run's median. */
const RUN_TOLERANCE = 0.025;

/**
 * Sequences of consecutive laps at a steady pace. One lap that doesn't fit (traffic, a mistake) is
 * skipped; two in a row end the sequence, which also splits push laps from the cool-down laps of a
 * qualifying run.
 */
function consistentRuns(stint: LapRecord[]): (LapRecord & { time: number })[][] {
  const out: (LapRecord & { time: number })[][] = [];
  let run: (LapRecord & { time: number })[] = [];
  let misses = 0;
  const close = () => {
    if (run.length) out.push(run);
    run = [];
    misses = 0;
  };
  for (const l of stint) {
    if (l.pitIn || l.pitOut) continue;
    const ok =
      l.time !== undefined &&
      (l.trackStatus ?? '1') === '1' &&
      (!run.length ||
        Math.abs(l.time - median(run.map((x) => x.time))!) <=
          median(run.map((x) => x.time))! * RUN_TOLERANCE);
    if (ok) {
      // A fitting lap after one miss continues the run; anything else starts one.
      if (!run.length || l.lap - run[run.length - 1]!.lap <= 2) run.push(l as LapRecord & { time: number });
      else {
        close();
        run.push(l as LapRecord & { time: number });
      }
      misses = 0;
    } else if (run.length && ++misses >= 2) {
      close();
      // This lap may start the next run.
      if (l.time !== undefined && (l.trackStatus ?? '1') === '1') run.push(l as LapRecord & { time: number });
    }
  }
  close();
  return out;
}

function toLongRun(num: string, kept: (LapRecord & { time: number })[]): LongRun {
  const first = kept[0]!;
  const points = kept.map((l) => ({
    age: l.tyreAge ?? (first.tyreAge ?? 0) + (l.lap - first.lap),
    lap: l.lap,
    ms: l.time,
  }));
  const { slope } = linearFit(
    points.map((p) => p.age),
    points.map((p) => p.ms),
  );
  return {
    num,
    compound: kept[kept.length - 1]!.compound,
    startAge: first.tyreAge,
    fromLap: first.lap,
    toLap: kept[kept.length - 1]!.lap,
    laps: points,
    avgMs: points.reduce((a, p) => a + p.ms, 0) / points.length,
    medianMs: median(points.map((p) => p.ms))!,
    degMs: slope,
  };
}

/** Long runs of every driver in a session. */
export function selectLongRuns(state: F1State): LongRun[] {
  return Object.entries(state.derived.laps).flatMap(([num, laps]) => detectLongRuns(num, laps));
}

/** Median pace and degradation per compound over several long runs. */
export function longRunsByCompound(
  runs: LongRun[],
): Record<string, { degMs: number; paceMs: number; runs: number; laps: number }> {
  const out: Record<string, { degMs: number; paceMs: number; runs: number; laps: number }> = {};
  const groups = new Map<string, LongRun[]>();
  for (const r of runs) if (r.compound) groups.set(r.compound, [...(groups.get(r.compound) ?? []), r]);
  for (const [compound, list] of groups) {
    out[compound] = {
      degMs: median(list.map((r) => r.degMs))!,
      paceMs: median(list.map((r) => r.medianMs))!,
      runs: list.length,
      laps: list.reduce((a, r) => a + r.laps.length, 0),
    };
  }
  return out;
}

// --- Theoretical best --------------------------------------------------------------------------------

export interface TheoreticalBest {
  /** Sum of the driver's best sectors (ms). */
  ms: number;
  /** Their best lap (ms), when known. */
  bestMs?: number;
  /** How much faster the theoretical lap is than the best lap (ms). */
  gainMs?: number;
}

/** Best sectors from TimingStats, or from the recorded laps when the feed has no stats. */
export function bestSectors(state: F1State, num: string): (number | undefined)[] {
  const stats = asList(state.topics.TimingStats?.Lines?.[num]?.BestSectors).map((s) =>
    parseLapTime(s?.Value),
  );
  if (stats.length === 3 && stats.every((x) => x !== undefined)) return stats;
  const out: (number | undefined)[] = [undefined, undefined, undefined];
  for (const l of state.derived.laps[num] ?? [])
    l.sectors.forEach((v, i) => {
      if (v !== undefined && i < 3 && (out[i] === undefined || v < out[i]!)) out[i] = v;
    });
  return out;
}

export function theoreticalBest(state: F1State, num: string): TheoreticalBest | undefined {
  const sectors = bestSectors(state, num);
  if (sectors.some((s) => s === undefined)) return undefined;
  const ms = sectors.reduce<number>((a, s) => a + s!, 0);
  const line = state.topics.TimingData?.Lines?.[num];
  const bestMs =
    parseLapTime(line?.BestLapTime?.Value) ??
    parseLapTime(state.topics.TimingStats?.Lines?.[num]?.PersonalBestLapTime?.Value);
  return { ms, bestMs, gainMs: bestMs !== undefined ? bestMs - ms : undefined };
}

// --- Qualifying projection ---------------------------------------------------------------------------

export interface QualiRow {
  num: string;
  /** Best time in the current part (ms). */
  bestMs?: number;
  /** Expected time of the lap in progress, when it is a push lap (ms). */
  projectedLapMs?: number;
  /** Best time once the lap in progress is done (ms). */
  projectedBestMs?: number;
  /** Order by best time now and after the laps in progress (1-based). */
  position: number;
  projectedPosition: number;
  /** Inside the cut-off now but projected to drop out. */
  danger: boolean;
  /** Outside the cut-off now but projected to get through. */
  rescue: boolean;
  /** Time to the projected cut-off: negative = this much inside, positive = needs this much (ms). */
  toCutoffMs?: number;
}

export interface QualiProjection {
  /** 1–3 for Q1–Q3 (or SQ1–SQ3). */
  part: number;
  /** Cars that go through to the next part; undefined in the last part. */
  advance?: number;
  /** Best time of the last car through now, and once the laps in progress are done (ms). */
  cutoffMs?: number;
  projectedCutoffMs?: number;
  rows: QualiRow[];
}

/** Push lap: not an out-lap, on track, first sector within this of the driver's best (ms). */
const PUSH_S1_MARGIN_MS = 500;

export function projectQualifying(state: F1State): QualiProjection | undefined {
  const td = state.topics.TimingData;
  const part = td?.SessionPart;
  if (!td?.Lines || !part) return undefined;
  const entries = td.NoEntries;
  const advance = entries?.[part];
  const lines = Object.entries(td.Lines).filter(
    ([num, l]) => num !== '_kf' && l && !l.KnockedOut && !l.Retired,
  );

  const rows = lines.map(([num, l]) => {
    const bestMs = parseLapTime(at(l.BestLapTimes, part - 1)?.Value);
    const ip = state.derived.inProgress[num];
    let projectedLapMs: number | undefined;
    if (ip && !l.InPit && !ip.pitOut && ip.sectors[0] !== undefined) {
      // The rest of the lap at the pace of the driver's best lap, or their best sectors.
      const reference = referenceSectors(state, num, bestMs);
      const s1Ref = reference[0];
      if (s1Ref !== undefined && ip.sectors[0] <= s1Ref + PUSH_S1_MARGIN_MS) {
        let total = 0;
        let ok = true;
        for (let i = 0; i < 3; i++) {
          const v = ip.sectors[i] ?? reference[i];
          if (v === undefined) ok = false;
          else total += v;
        }
        if (ok) projectedLapMs = total;
      }
    }
    const projectedBestMs =
      projectedLapMs !== undefined && (bestMs === undefined || projectedLapMs < bestMs)
        ? projectedLapMs
        : bestMs;
    return { num, bestMs, projectedLapMs, projectedBestMs };
  });

  const order = (key: 'bestMs' | 'projectedBestMs') =>
    [...rows].sort((a, b) => (a[key] ?? Infinity) - (b[key] ?? Infinity)).map((r) => r.num);
  const now = order('bestMs');
  const next = order('projectedBestMs');
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const cutoffMs = advance !== undefined ? byNum.get(now[advance - 1] ?? '')?.bestMs : undefined;
  const projectedCutoffMs =
    advance !== undefined ? byNum.get(next[advance - 1] ?? '')?.projectedBestMs : undefined;
  // The first car out: what everyone inside has to stay ahead of.
  const firstOut = advance !== undefined ? byNum.get(next[advance] ?? '')?.projectedBestMs : undefined;

  const out: QualiRow[] = next.map((num, i) => {
    const r = byNum.get(num)!;
    const position = now.indexOf(num) + 1;
    const projectedPosition = i + 1;
    const insideNow = advance === undefined || (r.bestMs !== undefined && position <= advance);
    const insideNext =
      advance === undefined || (r.projectedBestMs !== undefined && projectedPosition <= advance);
    let toCutoffMs: number | undefined;
    if (advance !== undefined && r.projectedBestMs !== undefined) {
      if (insideNext && firstOut !== undefined) toCutoffMs = r.projectedBestMs - firstOut;
      else if (!insideNext && projectedCutoffMs !== undefined)
        toCutoffMs = r.projectedBestMs - projectedCutoffMs;
    }
    return {
      ...r,
      position,
      projectedPosition,
      danger: insideNow && !insideNext,
      rescue: !insideNow && insideNext,
      toCutoffMs,
    };
  });
  return { part, advance, cutoffMs, projectedCutoffMs, rows: out };
}

/** Sector times to expect for the rest of a lap: those of the best lap, else the best sectors. */
function referenceSectors(state: F1State, num: string, bestMs: number | undefined): (number | undefined)[] {
  const laps = state.derived.laps[num] ?? [];
  const best = bestMs !== undefined ? laps.find((l) => l.time === bestMs) : undefined;
  if (best && best.sectors.length === 3 && best.sectors.every((s) => s !== undefined)) return best.sectors;
  return bestSectors(state, num);
}
