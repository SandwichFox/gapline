// A season's pit stops race by race, for the season pit stop statistics. Jolpica has them per race
// only (from 2012), so a season is one request per Grand Prix run, cached on disk. From 2025 the
// time standing in the box is added from OpenF1, one more request per race; where OpenF1 is not
// reachable (it is locked during live sessions) the stops come without it. From 2018 DHL's own
// standing times (hundredths, every stop) and the video of each race's fastest stop come with them,
// and where DHL has a race OpenF1 is not asked.

import type { PitStanding, PitStopsResponse } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import { Memo } from '../cache/memo';
import type { Logger } from '../log';
import type { Dhl, DhlEvent } from '../sources/dhl';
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

/** The first season DHL has standing times for. */
export const FIRST_DHL = 2018;

/** A surname as both sources would agree on it: no accents, case or punctuation. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/** DHL's event for a Jolpica race: run on the same day, give or take one. */
export function dhlEvent(events: DhlEvent[], race: Pick<JolpicaRace, 'date'>): DhlEvent | undefined {
  const day = Date.parse(race.date);
  return events.find((e) => e.date && e.stops.length && Math.abs(Date.parse(e.date) - day) <= DAY);
}

/** DHL's stops with Jolpica's driver ids, matched by surname among the race's finishers. */
export function dhlStanding(event: DhlEvent, race: Pick<JolpicaRace, 'Results'>): PitStanding[] {
  const ids = new Map<string, string>();
  for (const r of race.Results ?? []) ids.set(plain(r.Driver.familyName), r.Driver.driverId);
  const out: PitStanding[] = [];
  for (const [i, s] of event.stops.entries()) {
    const driver = ids.get(plain(s.lastName));
    if (!driver) continue;
    out.push({
      driver,
      ...(s.lap ? { lap: s.lap } : {}),
      stationary: s.time,
      ...(s.irregular ? { irregular: true as const } : {}),
      // DHL's video is of the quickest stop, the first of the list.
      ...(i === 0 && event.video ? { video: event.video } : {}),
    });
  }
  return out;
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
    dhl?: Pick<Dhl, 'season'>;
    log?: Pick<Logger, 'warn'>;
    now?: () => number;
  },
): void {
  const now = deps.now ?? Date.now;
  // A season is put together from a few dozen cached answers; the result is kept for a quarter of
  // an hour and then worked out again behind the one already sent.
  const seasons = new Memo<PitStopsResponse>(15 * 60_000, 16, now);
  app.get<{ Params: { year: string } }>('/api/pitstops/:year', async (req, reply) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2100)
      return reply.code(400).send({ error: 'invalid year' });
    const out = await seasons.get(String(year), () => season(year));
    reply.header('cache-control', 'public, max-age=900');
    return out;
  });

  async function season(year: number): Promise<PitStopsResponse> {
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
    const events =
      deps.dhl && year >= FIRST_DHL
        ? await deps.dhl
            // An event not run yet, or of the last week, may still be missing its stops.
            .season(year, (e) => (!e.date || now() - Date.parse(e.date) < 7 * DAY ? 3600_000 : 30 * DAY))
            .catch((err: unknown) => {
              deps.log?.warn({ err, year }, 'no DHL pit stop times');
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
        const event = dhlEvent(events, race);
        const dhl = event ? dhlStanding(event, race) : [];
        const session = dhl.length ? undefined : raceSession(sessions, race);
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
        return { round: Number(race.round), stops, ...(dhl.length ? { dhl } : {}) };
      }),
    );
    return out;
  }
}
