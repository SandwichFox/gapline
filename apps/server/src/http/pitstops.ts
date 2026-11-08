// A season's pit stops race by race, for the season pit stop statistics. Jolpica has them per race
// only (from 2012), so a season is one request per Grand Prix run, cached on disk.

import type { PitStopsResponse } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { Jolpica } from '../sources/jolpica';

/** "22.345" or "1:02.345" in seconds; nothing for anything else. */
export function parseDuration(s: string): number | undefined {
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(s.trim());
  if (!m) return undefined;
  return Number(m[1] ?? 0) * 60 + Number(m[2]);
}

const DAY = 86400_000;

export function registerPitStops(
  app: FastifyInstance,
  jolpica: Pick<Jolpica, 'seasonResults' | 'pitStops'>,
  now: () => number = Date.now,
): void {
  app.get<{ Params: { year: string } }>('/api/pitstops/:year', async (req, reply) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2100)
      return reply.code(400).send({ error: 'invalid year' });
    const out: PitStopsResponse = { year, rounds: [] };
    if (year < 2012) return out;
    const races = await jolpica.seasonResults(year);
    out.rounds = await Promise.all(
      races.map(async (race) => {
        // A race of the last week may still be missing its stops: look again within the hour.
        const recent = now() - Date.parse(race.date) < 7 * DAY;
        const stops = await jolpica.pitStops(year, Number(race.round), recent ? 3600_000 : 30 * DAY);
        return {
          round: Number(race.round),
          stops: stops.flatMap((s) => {
            const duration = parseDuration(s.duration);
            return duration === undefined
              ? []
              : [{ driver: s.driverId, lap: Number(s.lap), stop: Number(s.stop), duration }];
          }),
        };
      }),
    );
    reply.header('cache-control', 'public, max-age=900');
    return out;
  });
}
