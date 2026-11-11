// Race prediction: the rest of a race played out many times from the laps driven so far (Monte
// Carlo), with each car's pace and tyre wear, the stops it still has to make, safety cars and
// retirements. The chances of winning, a podium and points come from how often each car ends there.

import type { LapRecord } from '../state/state';
import type { SessionKind } from '../state/session';
import { cleanLaps, fitDegradation, median, referencePace } from './pace';

/** Chance per lap that a safety car comes out (about one in every two races). */
export const SC_PER_LAP = 0.012;
/** Chance per car and lap of retiring (about one or two cars a race). */
export const DNF_PER_LAP = 0.0012;
/** How much faster on pace than the car ahead a car must be to get past it (ms per lap). */
export const OVERTAKE_MS = 300;
/** Chance per lap that a car close behind and faster, but not by that much, still gets past. */
const LUCKY_PASS = 0.05;
/** How close behind a car that can't pass stays (ms). */
const FOLLOW_MS = 400;
/** Gap between cars when the safety car has bunched them up (ms). */
const SC_GAP_MS = 800;
/** Longest a set of tyres lasts in a race (laps). */
const MAX_STINT: Record<string, number> = { SOFT: 24, MEDIUM: 34, HARD: 44 };
const DRY = ['SOFT', 'MEDIUM', 'HARD'];

export interface PredictionCar {
  num: string;
  /** Behind the leader (ms). */
  gapMs: number;
  /** Lap time now, at the current tyre age (ms). */
  paceMs: number;
  /** Lap time added per lap of tyre age (ms); includes the fuel getting lighter. */
  degMs: number;
  /** Spread of the lap times around that (ms). */
  spreadMs: number;
  tyreAge: number;
  compound?: string;
  /** Stops still to make. */
  stops: number;
  /** Open time penalties (ms). */
  penaltyMs: number;
}

export interface PredictionInput {
  /** The leader's laps completed. */
  lap: number;
  totalLaps: number;
  kind: SessionKind;
  /** Running cars, in their order on track. */
  cars: PredictionCar[];
  /** Retired cars. */
  out: string[];
  pitLossMs: number;
  /** A stop under the safety car (ms). */
  scPitLossMs: number;
}

export interface DriverOdds {
  num: string;
  /** Chances, 0..1. */
  win: number;
  podium: number;
  points: number;
  dnf: number;
  /** Average finishing position (retirements count as last). */
  expected: number;
  /** Lap time now against the leader's (ms; negative is faster). */
  paceDeltaMs?: number;
  stops: number;
  gapMs?: number;
  penaltyMs: number;
}

export interface RacePrediction {
  lap: number;
  totalLaps: number;
  runs: number;
  /** Most likely winner first; the cars with less than 1 % by expected finish. */
  odds: DriverOdds[];
}

/** Places that score: ten in a race, eight in a sprint. */
export const pointsPlaces = (kind: SessionKind) => (kind === 'sprint' ? 8 : 10);

/** Gap to the leader from the feed ("+1.234", "1 LAP", "LAP 12" for the leader) in ms. */
export function parseGapToLeader(gap: string | undefined, lapMs: number): number | undefined {
  if (!gap || /^LAP\b/i.test(gap.trim())) return 0;
  const laps = /^(\d+)\s*LAPS?$/i.exec(gap.trim());
  if (laps) return Number(laps[1]) * lapMs;
  const s = Number(gap.replace('+', ''));
  return Number.isFinite(s) ? s * 1000 : undefined;
}

/** The stops a car still has to make: a second dry compound in a dry race, and tyres to the end. */
export function stopsLeft(laps: LapRecord[], lapsLeft: number, kind: SessionKind): number {
  const last = laps.at(-1);
  if (!last || lapsLeft <= 0) return 0;
  const compound = last.compound?.toUpperCase();
  const used = new Set(laps.map((l) => l.compound?.toUpperCase()).filter((c) => c && DRY.includes(c)));
  const wet = laps.some((l) => l.compound && !DRY.includes(l.compound.toUpperCase()));
  const rule = kind === 'race' && !wet && used.size < 2 ? 1 : 0;
  const stint = MAX_STINT[compound ?? ''];
  const wear = stint ? Math.max(0, Math.ceil(((last.tyreAge ?? 0) + lapsLeft) / stint) - 1) : 0;
  return Math.min(2, Math.max(rule, wear));
}

function spreadOf(laps: LapRecord[]): number | undefined {
  const times = cleanLaps(laps)
    .slice(-8)
    .map((l) => l.time);
  if (times.length < 4) return undefined;
  const m = median(times)!;
  const sd = Math.sqrt(times.reduce((a, x) => a + (x - m) ** 2, 0) / times.length);
  return Math.min(900, Math.max(200, sd));
}

/**
 * Where the race stood when the leader had completed `upToLap` laps, from the laps driven up to
 * then. Undefined before the first lap, outside races and without a race distance.
 */
export function predictionInput(opts: {
  laps: Record<string, LapRecord[]>;
  upToLap: number;
  totalLaps: number | undefined;
  kind: SessionKind;
  pitLossMs: number;
  scPitLossMs: number;
  penaltiesMs?: Record<string, number>;
}): PredictionInput | undefined {
  const { upToLap: k, totalLaps, kind } = opts;
  if ((kind !== 'race' && kind !== 'sprint') || !totalLaps || k < 1) return undefined;
  const lapsLeft = Math.max(0, totalLaps - k);
  const sofar = Object.entries(opts.laps).map(([num, all]) => ({
    num,
    laps: all.filter((l) => l.lap <= k),
  }));
  const paces = sofar.map((d) => referencePace(d.laps)).filter((p): p is number => p !== undefined);
  const fieldPace = median(paces) ?? 90_000;
  const cars: PredictionCar[] = [];
  const out: string[] = [];
  for (const { num, laps } of sofar) {
    const last = laps.at(-1);
    if (!last) continue;
    // A car that stopped completing laps three laps ago has retired.
    if (last.lap < k - 2 && !/LAP/i.test(last.gapToLeader ?? '')) {
      out.push(num);
      continue;
    }
    const pace = referencePace(laps) ?? fieldPace + 1500;
    const gap = parseGapToLeader(last.gapToLeader, fieldPace);
    if (gap === undefined) continue;
    cars.push({
      num,
      gapMs: gap,
      paceMs: pace,
      degMs: Math.min(300, Math.max(-100, fitDegradation(laps)?.slopeMs ?? 50)),
      spreadMs: spreadOf(laps) ?? 450,
      tyreAge: last.tyreAge ?? 0,
      compound: last.compound,
      stops: stopsLeft(laps, lapsLeft, kind),
      penaltyMs: opts.penaltiesMs?.[num] ?? 0,
    });
  }
  if (!cars.length) return undefined;
  cars.sort((a, b) => a.gapMs - b.gapMs);
  return {
    lap: k,
    totalLaps,
    kind,
    cars,
    out,
    pitLossMs: opts.pitLossMs,
    scPitLossMs: opts.scPitLossMs,
  };
}

/** A small seeded random number generator (mulberry32), so a prediction comes out the same each time. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** About normally distributed (mean 0, spread 1): a sum of four uniform numbers, cheaper than Box-Muller. */
function normal(rng: () => number): number {
  return (rng() + rng() + rng() + rng() - 2) * 1.7320508;
}

/** Plays the rest of the race `runs` times; the odds of each car, most likely winner first. */
export function predictRace(
  input: PredictionInput,
  opts: { runs?: number; seed?: number; scPerLap?: number; dnfPerLap?: number } = {},
): RacePrediction {
  const runs = opts.runs ?? 2000;
  const scPerLap = opts.scPerLap ?? SC_PER_LAP;
  const dnfPerLap = opts.dnfPerLap ?? DNF_PER_LAP;
  const rng = random(opts.seed ?? input.lap * 7919 + input.totalLaps);
  const { cars } = input;
  const n = cars.length;
  const lapsLeft = Math.max(0, input.totalLaps - input.lap);
  const scoring = pointsPlaces(input.kind);
  const total = n + input.out.length;
  const win = new Float64Array(n);
  const podium = new Float64Array(n);
  const points = new Float64Array(n);
  const dnfs = new Float64Array(n);
  const posSum = new Float64Array(n);

  const t = new Float64Array(n);
  const lapTime = new Float64Array(n);
  const base = new Float64Array(n);
  const age = new Float64Array(n);
  const fresh = new Float64Array(n);
  const stops = new Int32Array(n);
  const stopAt = new Int32Array(n);
  const alive = new Uint8Array(n);
  const pitted = new Uint8Array(n);
  let order: number[];
  const stints = cars.map((c) => MAX_STINT[c.compound?.toUpperCase() ?? ''] ?? 30);

  const planStop = (i: number, lap: number) => {
    const left = lapsLeft - lap;
    const stint = stints[i]!;
    // Spread the stops evenly over what is left, no later than the tyres last, give or take.
    const even = Math.round(left / (stops[i]! + 1));
    const byWear = Math.round(stint * 0.85 - age[i]!);
    const target = Math.min(even, Math.max(1, byWear)) + Math.round(normal(rng) * 2);
    stopAt[i] = lap + Math.min(Math.max(1, left - 1), Math.max(1, target));
  };

  for (let run = 0; run < runs; run++) {
    for (let i = 0; i < n; i++) {
      const c = cars[i]!;
      t[i] = c.gapMs;
      age[i] = c.tyreAge;
      // The pace on new tyres: today's less the wear so far.
      fresh[i] = c.paceMs - c.degMs * c.tyreAge;
      stops[i] = c.stops;
      alive[i] = 1;
      if (stops[i]) planStop(i, 0);
    }
    order = cars.map((_, i) => i);
    let sc = 0;
    for (let lap = 1; lap <= lapsLeft; lap++) {
      if (!sc && rng() < scPerLap) {
        sc = 3 + Math.floor(rng() * 3);
        // The field bunched up behind the safety car, in its order; a stop now is cheap.
        const running = order.filter((i) => alive[i]);
        const head = t[running[0]!]!;
        running.forEach((i, j) => (t[i] = head + j * SC_GAP_MS));
        for (const i of running) if (stops[i] && stopAt[i]! - lap <= 10 && rng() < 0.75) stopAt[i] = lap;
      }
      for (let i = 0; i < n; i++) {
        pitted[i] = 0;
        if (!alive[i]) continue;
        if (rng() < dnfPerLap) {
          alive[i] = 0;
          continue;
        }
        const c = cars[i]!;
        base[i] = fresh[i]! + c.degMs * age[i]!;
        lapTime[i] = sc ? 0 : base[i]! + normal(rng) * c.spreadMs;
        if (stops[i] && lap >= stopAt[i]!) {
          lapTime[i] = lapTime[i]! + (sc ? input.scPitLossMs : input.pitLossMs) + Math.abs(normal(rng)) * 800;
          age[i] = 0;
          stops[i] = stops[i]! - 1;
          pitted[i] = 1;
          if (stops[i]) planStop(i, lap);
        }
        t[i] = t[i]! + lapTime[i]!;
        age[i] = age[i]! + 1;
      }
      if (!sc) {
        // On track a car only gets past when it is clearly faster; otherwise it stays behind.
        for (let j = 1; j < order.length; j++) {
          const cur = order[j]!;
          const ahead = order[j - 1]!;
          if (!alive[cur] || !alive[ahead] || pitted[cur] || pitted[ahead]) continue;
          if (t[cur]! >= t[ahead]! + FOLLOW_MS) continue;
          const faster = base[ahead]! - base[cur]!;
          if (faster < OVERTAKE_MS && !(faster > 0 && rng() < LUCKY_PASS)) t[cur] = t[ahead]! + FOLLOW_MS;
        }
      } else sc--;
      order = order.sort((a, b) => t[a]! - t[b]!);
    }
    for (let i = 0; i < n; i++) if (alive[i]) t[i] = t[i]! + cars[i]!.penaltyMs;
    const finish = order.filter((i) => alive[i]).sort((a, b) => t[a]! - t[b]!);
    finish.forEach((i, p) => {
      if (p === 0) win[i] = win[i]! + 1;
      if (p < 3) podium[i] = podium[i]! + 1;
      if (p < scoring) points[i] = points[i]! + 1;
      posSum[i] = posSum[i]! + p + 1;
    });
    for (let i = 0; i < n; i++)
      if (!alive[i]) {
        dnfs[i] = dnfs[i]! + 1;
        posSum[i] = posSum[i]! + total;
      }
  }

  const leader = cars[0]!;
  const odds: DriverOdds[] = cars.map((c, i) => ({
    num: c.num,
    win: win[i]! / runs,
    podium: podium[i]! / runs,
    points: points[i]! / runs,
    dnf: dnfs[i]! / runs,
    expected: posSum[i]! / runs,
    paceDeltaMs: c.paceMs - leader.paceMs,
    stops: c.stops,
    gapMs: c.gapMs,
    penaltyMs: c.penaltyMs,
  }));
  for (const num of input.out)
    odds.push({ num, win: 0, podium: 0, points: 0, dnf: 1, expected: total, stops: 0, penaltyMs: 0 });
  // The cars with a real chance by it, the rest by where they are expected to finish.
  const group = (o: DriverOdds) => (o.win >= 0.01 ? 0 : 1);
  odds.sort((a, b) => group(a) - group(b) || (group(a) ? 0 : b.win - a.win) || a.expected - b.expected);
  return { lap: input.lap, totalLaps: input.totalLaps, runs, odds };
}
