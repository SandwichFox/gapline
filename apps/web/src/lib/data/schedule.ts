// Where the season stands: the next session, the last race, the time until a session.

import { FORECAST_HORIZON_DAYS, type ScheduleRound, type ScheduleSession } from '@gapline/core';

/** How long a session is taken to last; the race longer than the rest. */
export const sessionLength = (s: ScheduleSession) => (s.kind === 'race' ? 2 * 3600_000 : 3600_000);

/** The session on now or next, with its weekend. */
export function nextSession(
  rounds: ScheduleRound[],
  now: number,
): { round: ScheduleRound; session: ScheduleSession } | undefined {
  for (const round of rounds)
    for (const session of round.sessions)
      if (Date.parse(session.start) + sessionLength(session) > now) return { round, session };
  return undefined;
}

/** The last weekend whose race is over (with time for the result to be in). */
export function lastRace(rounds: ScheduleRound[], now: number): ScheduleRound | undefined {
  return rounds.findLast((r) => {
    const race = r.sessions.find((s) => s.kind === 'race');
    return race !== undefined && Date.parse(race.start) + 3 * 3600_000 < now;
  });
}

/** A weekend has a forecast once one of its sessions is within the forecast horizon. */
export const forecastDue = (r: ScheduleRound, now: number) =>
  r.lat !== undefined &&
  r.sessions.some((s) => {
    const t = Date.parse(s.start);
    return t + sessionLength(s) > now && t < now + FORECAST_HORIZON_DAYS * 86400_000;
  });

/** A time span in whole days, hours, minutes and seconds. */
export function splitDuration(ms: number): { d: number; h: number; m: number; s: number } {
  const t = Math.max(0, ms);
  return {
    d: Math.floor(t / 86400_000),
    h: Math.floor((t % 86400_000) / 3600_000),
    m: Math.floor((t % 3600_000) / 60_000),
    s: Math.floor((t % 60_000) / 1000),
  };
}

/** Where a weekend stands: over, under way, the next one, or further off. */
export type RoundStatus = 'done' | 'live' | 'next' | 'upcoming';

/** How long after a race starts its weekend counts as done (ms). */
export const RACE_DONE_MS = 3 * 3600_000;

export function roundStatus(rounds: readonly ScheduleRound[], r: ScheduleRound, now: number): RoundStatus {
  const done = (x: ScheduleRound) => {
    const last = x.sessions.at(-1);
    return last ? Date.parse(last.start) + RACE_DONE_MS < now : false;
  };
  if (done(r)) return 'done';
  if (r.sessions[0] && Date.parse(r.sessions[0].start) <= now) return 'live';
  return rounds.find((x) => !done(x))?.round === r.round ? 'next' : 'upcoming';
}

/** The weekend the calendar opens on: the one under way or next, else the season's last. */
export function focusRound(rounds: readonly ScheduleRound[], now: number): ScheduleRound | undefined {
  return rounds.find((r) => roundStatus(rounds, r, now) !== 'done') ?? rounds.at(-1);
}
