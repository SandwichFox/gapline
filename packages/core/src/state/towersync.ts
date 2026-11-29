// Finds how far a TV or stream runs behind live timing from what its timing tower shows. The
// order of the drivers and the times beside them, read from pictures of the broadcast, are
// compared with the tower that live timing showed at each moment before: the delay is how far
// back the two agree best.

import type { FeedEvent } from './types';
import { applyEvent, type F1State } from './state';
import { parseGap } from './time';

/** A value of one driver's tower row and the times it changed: `[t, value]`, in time order. */
export type TowerTrack = [number, number | null][];

/** How the timing tower changed over a stretch of a session. */
export interface TowerLog {
  /** The stretch covered, on F1's clock. */
  from: number;
  to: number;
  /** Per racing number: position, gap to the leader and interval to the car ahead (ms). */
  drivers: Record<string, { pos: TowerTrack; gap: TowerTrack; int: TowerTrack }>;
  /** The lap count the tower shows ("LAP 23/57"): it moves on as the leader starts a lap. */
  laps?: TowerTrack;
}

/** What one picture of the broadcast showed. */
export interface TowerReading {
  /** When the picture was taken, as the time at the live edge of the data. */
  at: number;
  /** The rows read, top to bottom: racing number and the time beside it in ms, if one was read. */
  rows: { num: string; ms?: number }[];
  /** The lap count on the tower, if it was read. */
  lap?: number;
}

export interface StreamDelay {
  delayMs: number;
  /** The delays that fit the pictures as well as `delayMs`, around it. */
  fromMs: number;
  toMs: number;
  /** Share of what was read that fits at that delay, 0–1. */
  fit: number;
  /** Pictures that could be checked at that delay. */
  readings: number;
  /** Whether the best delay stands out clearly from any other. */
  sure: boolean;
}

/** Gap or interval value in ms: 0 for the leader, null when there is no time (laps down, none). */
function gapMs(value: string | undefined): number | null {
  const g = parseGap(value);
  if (g.kind === 'time') return g.ms;
  if (g.kind === 'leader') return 0;
  return null;
}

function rowValues(state: F1State): Record<string, [number | null, number | null, number | null]> {
  const out: Record<string, [number | null, number | null, number | null]> = {};
  for (const [num, line] of Object.entries(state.topics.TimingData?.Lines ?? {})) {
    const pos = Number(line.Position);
    out[num] = [
      Number.isFinite(pos) && pos > 0 ? pos : null,
      gapMs(line.GapToLeader),
      gapMs(line.IntervalToPositionAhead?.Value),
    ];
  }
  return out;
}

/**
 * The tower's changes from `start` (the state at `from`) through `events`, up to `to`. Only
 * timing data matters, so other events are skipped.
 */
export function buildTowerLog(
  start: F1State,
  events: Iterable<FeedEvent>,
  from: number,
  to: number,
): TowerLog {
  const drivers: TowerLog['drivers'] = {};
  const record = (t: number, values: ReturnType<typeof rowValues>) => {
    for (const [num, [pos, gap, int]] of Object.entries(values)) {
      const d = (drivers[num] ??= { pos: [], gap: [], int: [] });
      for (const [track, v] of [
        [d.pos, pos],
        [d.gap, gap],
        [d.int, int],
      ] as const) {
        const last = track[track.length - 1];
        if (!last || last[1] !== v) track.push([t, v]);
      }
    }
  };
  const laps: TowerTrack = [];
  const recordLap = (t: number, s: F1State) => {
    const lap = s.topics.LapCount?.CurrentLap ?? null;
    if (laps[laps.length - 1]?.[1] !== lap) laps.push([t, lap]);
  };
  let state = start;
  record(from, rowValues(state));
  recordLap(from, state);
  for (const ev of events) {
    if (ev.t <= from || (ev.topic !== 'TimingData' && ev.topic !== 'LapCount')) continue;
    if (ev.t > to) break;
    state = applyEvent(state, ev);
    if (ev.topic === 'LapCount') recordLap(ev.t, state);
    else record(ev.t, rowValues(state));
  }
  return { from, to, drivers, laps };
}

/** A track's value at `t`: the last change at or before it. */
function valueAt(track: TowerTrack, t: number): number | null {
  let lo = 0;
  let hi = track.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid]![0] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? track[lo - 1]![1] : null;
}

/** The tower as it stood at `t`. */
export function towerAt(
  log: TowerLog,
  t: number,
): { num: string; pos: number; gap: number | null; int: number | null }[] {
  const rows = [];
  for (const [num, d] of Object.entries(log.drivers)) {
    const pos = valueAt(d.pos, t);
    if (pos === null) continue;
    rows.push({ num, pos, gap: valueAt(d.gap, t), int: valueAt(d.int, t) });
  }
  return rows.sort((a, b) => a.pos - b.pos);
}

/**
 * The tower shows tenths, rounded or cut off depending on the broadcaster, while live timing has
 * thousandths: a time read matches when it is within this much.
 */
const TIME_TOLERANCE_MS = 110;

/**
 * Points for the lap count. Gaps a few tenths apart fit many moments by chance, but the lap count
 * on the tower holds for a whole lap: a moment on another lap is ruled out.
 */
const LAP_POINTS = 12;

/** How well a picture fits the tower at `t`: points scored and points possible. */
export function scoreReading(
  log: TowerLog,
  reading: TowerReading,
  t: number,
): { score: number; max: number } {
  let pairs = 0;
  let inOrder = 0;
  let times = 0;
  let gaps = 0;
  let ints = 0;
  let prevPos: number | null = null;
  for (const row of reading.rows) {
    const d = log.drivers[row.num];
    const pos = d ? valueAt(d.pos, t) : null;
    if (prevPos !== null && pos !== null) {
      pairs++;
      if (pos > prevPos) inOrder++;
    }
    if (pos !== null) prevPos = pos;
    // The leader's row shows no time (or "Leader"/"Interval"), so a time read there is noise.
    if (!d || row.ms === undefined || row.ms <= 0) continue;
    times++;
    const gap = valueAt(d.gap, t);
    const int = valueAt(d.int, t);
    if (gap !== null && Math.abs(gap - row.ms) <= TIME_TOLERANCE_MS) gaps++;
    if (int !== null && Math.abs(int - row.ms) <= TIME_TOLERANCE_MS) ints++;
  }
  // Times say more than the order, which changes rarely: a time counts double. The tower shows
  // either gaps to the leader or intervals, so whichever fits better.
  let lapScore = 0;
  let lapMax = 0;
  if (reading.lap !== undefined && log.laps?.length) {
    lapMax = LAP_POINTS;
    if (valueAt(log.laps, t) === reading.lap) lapScore = LAP_POINTS;
  }
  return { score: inOrder + 2 * Math.max(gaps, ints) + lapScore, max: pairs + 2 * times + lapMax };
}

/** How much worse than the best any other moment has to fit for the answer to be sure. */
const RIVAL_GAP = 0.15;

export interface FindDelayOptions {
  maxDelayMs?: number;
  stepMs?: number;
}

/**
 * The delay at which the pictures fit the tower log best. Undefined until a picture with enough
 * in it can be checked against the log.
 */
export function findStreamDelay(
  log: TowerLog,
  readings: readonly TowerReading[],
  { maxDelayMs = 300_000, stepMs = 100 }: FindDelayOptions = {},
): StreamDelay | undefined {
  const steps = Math.floor(maxDelayMs / stepMs);
  const fits = new Float64Array(steps + 1).fill(-1);
  const counts = new Uint16Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    let score = 0;
    let max = 0;
    let n = 0;
    for (const r of readings) {
      const t = r.at - i * stepMs;
      // The log has to cover that moment; earlier than it, the tower isn't known.
      if (t < log.from || t > log.to) continue;
      const s = scoreReading(log, r, t);
      score += s.score;
      max += s.max;
      n++;
    }
    // Too little to go on: a picture or two with a handful of rows fits almost anywhere.
    if (max < 8) continue;
    fits[i] = score / max;
    counts[i] = n;
  }

  let best = -1;
  for (let i = 0; i <= steps; i++) if (fits[i]! > (best < 0 ? -1 : fits[best]!)) best = i;
  if (best < 0 || fits[best]! < 0) return undefined;
  const top = fits[best]!;
  // The run of equally good delays around the best: the true delay is somewhere in it.
  let lo = best;
  let hi = best;
  while (lo > 0 && fits[lo - 1]! >= top - 1e-9) lo--;
  while (hi < steps && fits[hi + 1]! >= top - 1e-9) hi++;
  // A second peak that fits nearly as well makes the answer doubtful. The slopes either side of
  // the best run fit nearly as well too, but only because they are next to it: the hill around
  // the best run (down to clearly worse fits) is left out.
  const floor = top - RIVAL_GAP;
  let left = lo;
  let right = hi;
  while (left > 0 && fits[left - 1]! > floor) left--;
  while (right < steps && fits[right + 1]! > floor) right++;
  let rival = 0;
  for (let i = 0; i <= steps; i++) if (i < left || i > right) rival = Math.max(rival, fits[i]!);
  const mid = Math.round((lo + hi) / 2);
  return {
    delayMs: mid * stepMs,
    fromMs: lo * stepMs,
    toMs: hi * stepMs,
    fit: top,
    readings: counts[mid]!,
    sure: top >= 0.6 && rival <= floor && (hi - lo) * stepMs <= 3000,
  };
}
