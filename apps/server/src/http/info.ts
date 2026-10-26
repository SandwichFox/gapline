// Season information from Jolpica: calendar, standings and results.

import type {
  ResultRow,
  ResultsResponse,
  ScheduleResponse,
  ScheduleRound,
  ScheduleSession,
  StandingsResponse,
} from '@f1dash/core';
import type { FastifyInstance } from 'fastify';
import {
  teamColourOf,
  tla,
  type Jolpica,
  type JolpicaRace,
  type JolpicaResult,
  type JolpicaSession,
} from '../sources/jolpica';

const at = (s?: JolpicaSession) => (s ? `${s.date}T${s.time ?? '12:00:00Z'}` : undefined);
const colour = (constructorId: string) => {
  const c = teamColourOf(constructorId);
  return c ? `#${c}` : undefined;
};

export function scheduleRound(r: JolpicaRace): ScheduleRound {
  const sessions: ScheduleSession[] = [];
  const add = (name: string, kind: ScheduleSession['kind'], s?: JolpicaSession) => {
    const start = at(s);
    if (start) sessions.push({ name, kind, start });
  };
  add('Practice 1', 'practice', r.FirstPractice);
  add('Practice 2', 'practice', r.SecondPractice);
  add('Practice 3', 'practice', r.ThirdPractice);
  add('Sprint Qualifying', 'sprint-qualifying', r.SprintQualifying ?? r.SprintShootout);
  add('Sprint', 'sprint', r.Sprint);
  add('Qualifying', 'qualifying', r.Qualifying);
  add('Race', 'race', { date: r.date, time: r.time });
  sessions.sort((a, b) => a.start.localeCompare(b.start));
  return {
    round: Number(r.round),
    name: r.raceName,
    circuit: r.Circuit.circuitName,
    locality: r.Circuit.Location.locality,
    country: r.Circuit.Location.country,
    lat: Number(r.Circuit.Location.lat) || undefined,
    lon: Number(r.Circuit.Location.long) || undefined,
    sessions,
  };
}

function resultRow(r: JolpicaResult): ResultRow {
  return {
    position: r.positionText,
    number: r.number,
    code: tla(r.Driver),
    name: `${r.Driver.givenName} ${r.Driver.familyName}`,
    team: r.Constructor.name,
    color: colour(r.Constructor.constructorId),
    grid: Number(r.grid) || undefined,
    laps: Number(r.laps),
    time: r.Time?.time,
    status: r.status,
    points: Number(r.points),
    fastestLap: r.FastestLap?.Time?.time,
    fastestLapRank: r.FastestLap?.rank ? Number(r.FastestLap.rank) : undefined,
  };
}

function yearOf(v: string | undefined): number {
  const y = Number(v ?? new Date().getUTCFullYear());
  if (!Number.isInteger(y) || y < 1950 || y > 2100)
    throw Object.assign(new Error('invalid year'), { statusCode: 400 });
  return y;
}

export function registerInfo(app: FastifyInstance, jolpica: Jolpica): void {
  app.get<{ Querystring: { year?: string } }>('/api/schedule', async (req): Promise<ScheduleResponse> => {
    const year = yearOf(req.query.year);
    return { year, rounds: (await jolpica.schedule(year)).map(scheduleRound) };
  });

  app.get<{ Querystring: { year?: string } }>('/api/standings', async (req): Promise<StandingsResponse> => {
    const year = yearOf(req.query.year);
    const [d, c] = await Promise.all([jolpica.driverStandings(year), jolpica.constructorStandings(year)]);
    return {
      year,
      round: d.round ? Number(d.round) : undefined,
      drivers: d.standings.map((s) => ({
        position: s.position ? Number(s.position) : undefined,
        positionText: s.positionText,
        points: Number(s.points),
        wins: Number(s.wins),
        name: `${s.Driver.givenName} ${s.Driver.familyName}`,
        code: tla(s.Driver),
        number: s.Driver.permanentNumber,
        team: s.Constructors.map((x) => x.name).join(' / '),
        nationality: s.Driver.nationality,
        color: colour(s.Constructors[s.Constructors.length - 1]?.constructorId ?? ''),
      })),
      constructors: c.standings.map((s) => ({
        position: s.position ? Number(s.position) : undefined,
        positionText: s.positionText,
        points: Number(s.points),
        wins: Number(s.wins),
        name: s.Constructor.name,
        nationality: s.Constructor.nationality,
        color: colour(s.Constructor.constructorId),
      })),
    };
  });

  app.get<{ Params: { year: string; round: string } }>('/api/results/:year/:round', async (req, reply) => {
    const year = yearOf(req.params.year);
    const round = Number(req.params.round);
    if (!Number.isInteger(round) || round < 1 || round > 30)
      return reply.code(400).send({ error: 'invalid round' });
    const [race, sprint, quali, schedule] = await Promise.all([
      jolpica.results(year, round),
      jolpica.sprint(year, round),
      jolpica.qualifying(year, round),
      jolpica.schedule(year),
    ]);
    const meta = race ?? schedule.find((r) => Number(r.round) === round);
    if (!meta) return reply.code(404).send({ error: 'no such round' });
    const res: ResultsResponse = {
      year,
      round,
      name: meta.raceName,
      circuit: meta.Circuit.circuitName,
      date: meta.date,
      race: (race?.Results ?? []).map(resultRow),
      sprint: sprint.map(resultRow),
      qualifying: quali.map((q) => ({
        position: q.position,
        number: q.number,
        code: tla(q.Driver),
        name: `${q.Driver.givenName} ${q.Driver.familyName}`,
        team: q.Constructor.name,
        color: colour(q.Constructor.constructorId),
        status: '',
        q1: q.Q1,
        q2: q.Q2,
        q3: q.Q3,
      })),
    };
    return res;
  });
}
