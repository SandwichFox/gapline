// When the lap card shows a car, and what: the lap as it is driven while it is a timed one, and
// the time of a lap just done for a few seconds after the line. Out-laps, in-laps and cool-downs,
// and cars in the pits, are no lap times to watch.

import type { InProgressLap, LapRecord } from '@gapline/core';

/** How much slower than the session's best a sector may be on a lap that is pushed. */
export const PACE = 1.1;
/** How long a lap's time stays up after the line (ms). */
export const HOLD_MS = 4000;
/** A lap running longer than this many times the session's best is none to watch any more. */
export const LAP_LIMIT = 2;
/** The same before the session has a best lap (ms). */
const MAX_LAP_MS = 5 * 60_000;

/**
 * The longest a lap runs and is still one to watch: twice the session's best. Longer, the car
 * has stopped, or the session with it, before it came round again.
 */
export function lapLimit(bestMs: number | undefined): number {
  return bestMs ? bestMs * LAP_LIMIT : MAX_LAP_MS;
}

export type LapView = {
  /** The lap being driven (its time so far and the sectors done), or the lap just done. */
  kind: 'running' | 'done';
  ms: number;
  sectors: (number | undefined)[];
  /** When the lap began. */
  startT: number;
};

export interface LapContext {
  /** Races and sprints: every lap is timed, however slow. */
  race: boolean;
  /** When the session, or the part of qualifying, ended; laps begun after it are cool-downs. */
  endedAt?: number;
  /** The session's best sectors (ms). */
  best: readonly (number | undefined)[];
  now: number;
}

interface CarNow {
  inPit: boolean;
  retired: boolean;
  stopped: boolean;
}

/**
 * What the card shows for a car: its lap while it is a timed one, the lap's time for a few
 * seconds once it is over, or nothing. Outside races the lap after a timed one is most often a
 * cool-down: it shows only once its first sector proves it another push.
 */
export function lapView(
  car: CarNow,
  lap: InProgressLap | undefined,
  prev: LapRecord | undefined,
  c: LapContext,
): LapView | undefined {
  if (car.inPit || car.retired || car.stopped || lap?.startT === undefined) return undefined;
  const elapsed = Math.max(0, c.now - lap.startT);
  const time = prev?.time;
  const after = prev !== undefined && time !== undefined && timed(prev, time, c);
  if (after && elapsed < HOLD_MS)
    return { kind: 'done', ms: time, sectors: prev.sectors, startT: prev.t - time };
  const ideal = c.best.every((b) => b !== undefined) ? c.best.reduce((a, b) => a! + b!, 0) : undefined;
  const pushing =
    beforeEnd(lap.startT, c) &&
    elapsed <= lapLimit(ideal) &&
    (c.race ||
      (!lap.pitOut && (!after || lap.sectors[0] !== undefined) && onPace(lap.sectors, c.best, elapsed)));
  return pushing ? { kind: 'running', ms: elapsed, sectors: lap.sectors, startT: lap.startT } : undefined;
}

const beforeEnd = (startT: number, c: LapContext) => c.endedAt === undefined || startT < c.endedAt;

/** A lap done that was a timed one: begun before the end; outside races pushed, from the line. */
function timed(l: LapRecord, time: number, c: LapContext): boolean {
  if (!beforeEnd(l.t - time, c)) return false;
  return c.race || (!l.pitOut && !l.pitIn && onPace(l.sectors, c.best));
}

/**
 * Whether a lap keeps the pace: no sector done much slower than the session's best, and on a lap
 * being driven (`elapsed`), the next one still within reach. Unknown bests hold no lap back.
 */
function onPace(
  sectors: readonly (number | undefined)[],
  best: LapContext['best'],
  elapsed?: number,
): boolean {
  let done = 0;
  for (let i = 0; i < 3; i++) {
    const s = sectors[i];
    const b = best[i];
    if (s === undefined) return elapsed === undefined || b === undefined || elapsed - done <= b * PACE;
    if (b !== undefined && s > b * PACE) return false;
    done += s;
  }
  return true;
}

/**
 * When the session (or the part of qualifying) last stopped running, if it is not running now.
 * Never seen running but over (the server started after it): from the first word of it.
 */
export function sessionEnd(log: readonly { t: number; status: string }[]): number | undefined {
  for (let i = log.length - 1; i >= 0; i--) if (log[i]!.status === 'Started') return log[i + 1]?.t;
  return log.some((s) => OVER.has(s.status)) ? log[0]!.t : undefined;
}
const OVER = new Set(['Finished', 'Finalised', 'Ends']);

/**
 * Where a lap done puts its car: its place among the others' times (in qualifying, those of this
 * part), and the gap to the fastest of them, negative when it beat them all.
 */
export function standing(ms: number, others: readonly number[]): { position: number; gap?: number } {
  const position = 1 + others.filter((t) => t <= ms).length;
  return { position, gap: others.length ? ms - Math.min(...others) : undefined };
}

/**
 * How a lap being driven compares with a reference lap (the fastest) at its last split: the time
 * so far against the reference's to the same point (ms; negative: ahead), after sector 1 or 2.
 */
export function splitGap(
  sectors: readonly (number | undefined)[],
  reference: readonly (number | undefined)[],
): { at: number; ms: number } | undefined {
  let own = 0;
  let theirs = 0;
  let at = 0;
  for (let i = 0; i < 2; i++) {
    const s = sectors[i];
    const r = reference[i];
    if (s === undefined || r === undefined) break;
    own += s;
    theirs += r;
    at = i + 1;
  }
  return at ? { at, ms: own - theirs } : undefined;
}

/**
 * The cars the automatic lap cards show, at most `n`: those on a timed lap, the player's first,
 * then the favourites, then the rest in the order their laps began; so a card, once up, stays
 * up for the lap unless the player or a favourite needs its place. In the order the laps began.
 */
export function autoCars<T extends { view: LapView; rank: number }>(cars: readonly T[], n: number): T[] {
  return [...cars]
    .sort((a, b) => a.rank - b.rank || a.view.startT - b.view.startT)
    .slice(0, n)
    .sort((a, b) => a.view.startT - b.view.startT);
}
