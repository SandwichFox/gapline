// What of a stored session's events is the session itself. F1's feed for a session can carry more:
// a rehearsal of the timing system the day before (with test cars), another session's data while
// F1 had not yet switched the session over, and hours of heartbeats once it is over. A recording
// that the server reopened on another day holds all of that in one file, and so can F1's archive.

import { asList, merge } from '../state/merge';
import { trackLocalToUtc } from '../state/session';
import { isKeyframe, type F1State } from '../state/state';
import { parseUtc } from '../state/time';
import type { FeedEvent, RaceControlMessage } from '../state/types';

/** "Started" counts as the session going live from this long before its scheduled start. */
export const RUN_LEAD_MS = 60 * 60_000;
/** Kept after F1 says the session ends (late classifications, the last messages). */
export const RUN_TAIL_MS = 10 * 60_000;
/** Race control messages from this long before the scheduled start belong to something else. */
export const STALE_MESSAGE_MS = 3 * 60 * 60_000;

/** Topics that describe the session, not a run of it: kept from before a reset. */
const CARRIED = new Set(['SessionInfo', 'DriverList', 'WeatherData', 'ChampionshipPrediction', 'Heartbeat']);

const statusOf = (ev: FeedEvent) =>
  ev.topic === 'SessionStatus' ? (ev.data as { Status?: string } | undefined)?.Status : undefined;

/**
 * The span of the session proper, or undefined when all of it is. It starts at F1's last reset of
 * the timing (an empty or fresh timing table sent as a keyframe, after timing data had already
 * come) before the session goes live, but never more than RUN_LEAD_MS before it goes live: F1 moves
 * its live timing to the next session as soon as one ends, so a recording can open a day before
 * its session (the race's, after qualifying), with no reset that tells where race day begins. It
 * ends a little after F1 says the session ends. Without the scheduled start there is no telling
 * which run is the session's: all of it is kept. `reset` is F1's reset, where there is one.
 */
export function sessionRun(
  events: readonly FeedEvent[],
  scheduledStart: number | undefined,
): { from?: number; reset?: number; to?: number } | undefined {
  if (scheduledStart === undefined) return undefined;
  const live = events.find((e) => e.t >= scheduledStart - RUN_LEAD_MS && statusOf(e) === 'Started')?.t;

  let reset: number | undefined;
  const until = live ?? scheduledStart;
  let timing = false;
  for (const e of events) {
    if (e.t > until) break;
    if (e.topic !== 'TimingData') continue;
    if (timing && !e.full && isKeyframe(e.data)) reset = e.t;
    timing = true;
  }
  const floor = until - RUN_LEAD_MS;
  const first = events[0]?.t;
  const from =
    reset !== undefined || (first !== undefined && first < floor)
      ? Math.max(reset ?? -Infinity, floor)
      : undefined;

  const after = live ?? from ?? floor;
  const ends = events.find((e) => e.t >= after && statusOf(e) === 'Ends')?.t;
  const to = ends === undefined ? undefined : ends + RUN_TAIL_MS;
  const last = events[events.length - 1]?.t;
  const cutsEnd = to !== undefined && last !== undefined && last > to;
  if (from === undefined && !cutsEnd) return undefined;
  return { from, reset, to: cutsEnd ? to : undefined };
}

/**
 * The session's own events (see sessionRun). What describes the session rather than a run of it
 * (its info, the drivers, the weather) is carried over a reset as it stood, as a snapshot at the
 * start; laps, pit stops, messages and telemetry from before it are dropped. What came after the
 * reset (or without one) but long before the session goes live is all carried as it stood, apart
 * from the telemetry.
 */
export function trimToRun(events: readonly FeedEvent[], scheduledStart: number | undefined): FeedEvent[] {
  const run = sessionRun(events, scheduledStart);
  if (!run) return events as FeedEvent[];
  const from = run.from ?? -Infinity;
  const to = run.to ?? Infinity;

  const carried = new Map<string, FeedEvent>();
  const out: FeedEvent[] = [];
  const reset = run.reset ?? -Infinity;
  for (const e of events) {
    if (e.t < from) {
      if (e.topic === 'TelemetryCar' || e.topic === 'TelemetryPos') continue;
      // Since F1's reset, all of it is this session's, as it stood when the run starts.
      if (e.t >= reset || CARRIED.has(e.topic)) carried.set(e.topic, foldInto(carried.get(e.topic), e));
      continue;
    }
    if (e.t > to) break;
    out.push(e);
  }
  const snapshot = [...carried.values()].map((e) => ({ ...e, t: from, full: true }));
  return [...snapshot, ...out];
}

// Folds an event into the topic's carried state, as applyEvent would (keyframes replace it).
function foldInto(prev: FeedEvent | undefined, e: FeedEvent): FeedEvent {
  if (!prev || e.full || isKeyframe(e.data)) return { ...e, data: merge(undefined, e.data) };
  return { ...e, data: merge(prev.data, e.data) };
}

/** When the session is scheduled to start (UTC ms), from its SessionInfo. */
export function scheduledStartOf(state: F1State): number | undefined {
  const info = state.topics.SessionInfo;
  const iso = trackLocalToUtc(info?.StartDate, info?.GmtOffset);
  return iso === undefined ? undefined : Date.parse(iso);
}

/**
 * The session's race control messages, with their place in F1's list. F1 can keep another
 * session's messages in the list (a practice's track limits at the top of the race's), dated hours
 * before this one: those are left out.
 */
export function sessionMessages(state: F1State): { m: RaceControlMessage; id: number }[] {
  const start = scheduledStartOf(state);
  const stale = start === undefined ? -Infinity : start - STALE_MESSAGE_MS;
  const out: { m: RaceControlMessage; id: number }[] = [];
  asList(state.topics.RaceControlMessages?.Messages).forEach((m, id) => {
    if (!m) return;
    const t = parseUtc(m.Utc);
    if (t === undefined || t >= stale) out.push({ m, id });
  });
  return out;
}
