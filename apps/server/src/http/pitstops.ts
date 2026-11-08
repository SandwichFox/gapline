// A season's pit stops race by race, for the season pit stop statistics. Jolpica has them per race
// only (from 2012), so a season is one request per Grand Prix run, cached on disk. From 2025 the
// time standing in the box is added from OpenF1, one more request per race; where OpenF1 is not
// reachable (it is locked during live sessions) the stops come without it.

import type { PitStopsResponse } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { Logger } from '../log';
import type { Jolpica, JolpicaRace } from '../sources/jolpica';
import type { OPit, OpenF1, OSession } from '../sources/openf1';

/** "22.345" or "1:02.345" in seconds; nothing for anything else. */
export function parseDuration(s: string): number | undefined {
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(s.trim());
  if (!m) return undefined;
  return Number(m[1] ?? 0) * 60 + Number(m[2]);
}

const DAY = 86400_000;

/** The first season OpenF1 has stationary times for. */
export const FIRST_STATIONARY = 2025;

/** OpenF1's Grand Prix session for a Jolpica race: a Race on the same day, give or take one. */
export function raceSession(sessions: OSession[], race: Pick<JolpicaRace, 'date'>): OSession | undefined {
  const day = Date.parse(race.date);
  return sessions
    .filter((s) => s.session_name === 'Race' && !s.is_cancelled)
    .map((s) => ({ s, off: Math.abs(Date.parse(s.date_start.slice(0, 10)) - day) }))
    .filter((x) => x.off <= DAY)
    .sort((a, b) => a.off - b.off)[0]?.s;
}

type Stop = PitStopsResponse['rounds'][number]['stops'][number];

/** Adds OpenF1's stationary times to the stops of the same driver on the same lap. */
export function addStationary(
  stops: Stop[],
  pits: OPit[],
  driverOf: (num: number) => string | undefined,
): Stop[] {
  const stationary = new Map<string, number>();
  for (const p of pits) {
    const driver = driverOf(p.driver_number);
    if (driver && p.stop_duration) stationary.set(`${driver}:${p.lap_number}`, p.stop_duration);
  }
  return stops.map((s) => {
    const t = stationary.get(`${s.driver}:${s.lap}`);
    return t === undefined ? s : { ...s, stationary: t };
  });
}

export function registerPitStops(
  app: FastifyInstance,
  deps: {
    jolpica: Pick<Jolpica, 'seasonResults' | 'pitStops'>;
    openf1?: Pick<OpenF1, 'sessions' | 'pits'>;
    log?: Pick<Logger, 'warn'>;
    now?: () => number;
  },
): void {
  const now = deps.now ?? Date.now;
  app.get<{ Params: { year: string } }>('/api/pitstops/:year', async (req, reply) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2100)
      return reply.code(400).send({ error: 'invalid year' });
    const out: PitStopsResponse = { year, rounds: [] };
    if (year < 2012) return out;
    const races = await deps.jolpica.seasonResults(year);
    const sessions =
      deps.openf1 && year >= FIRST_STATIONARY
        ? await deps.openf1.sessions(year).catch((err: unknown) => {
            deps.log?.warn({ err, year }, 'no OpenF1 sessions for stationary pit times');
            return [];
          })
        : [];
    out.rounds = await Promise.all(
      races.map(async (race) => {
        // A race of the last week may still be missing its stops: look again within the hour.
        const recent = now() - Date.parse(race.date) < 7 * DAY;
        const maxAge = recent ? 3600_000 : 30 * DAY;
        const list = await deps.jolpica.pitStops(year, Number(race.round), maxAge);
        let stops: Stop[] = list.flatMap((s) => {
          const duration = parseDuration(s.duration);
          return duration === undefined
            ? []
            : [{ driver: s.driverId, lap: Number(s.lap), stop: Number(s.stop), duration }];
        });
        const session = raceSession(sessions, race);
        if (session && deps.openf1 && stops.length) {
          try {
            const pits = await deps.openf1.pits(session.session_key, maxAge);
            const byNumber = new Map(
              (race.Results ?? []).map((r) => [Number(r.number), r.Driver.driverId] as const),
            );
            stops = addStationary(stops, pits, (n) => byNumber.get(n));
          } catch (err) {
            deps.log?.warn({ err, year, round: race.round }, 'no OpenF1 pit stops');
          }
        }
        return { round: Number(race.round), stops };
      }),
    );
    reply.header('cache-control', 'public, max-age=900');
    return out;
  });
}
