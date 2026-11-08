// A season's results round by round, from Jolpica (results, sprints, qualifying and the calendar;
// about a dozen cached requests per season).

import type { ResultOutcome, SeasonResponse, SeasonResult, SeasonRound } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import {
  teamColourOf,
  tla,
  type Jolpica,
  type JolpicaQualifying,
  type JolpicaRace,
  type JolpicaResult,
} from '../sources/jolpica';

/** What a published result means; lapped cars are classified finishers. */
export function classifyResult(r: Pick<JolpicaResult, 'positionText'>): ResultOutcome {
  const t = r.positionText;
  if (/^\d+$/.test(t)) return 'finished';
  if (t === 'D' || t === 'E') return 'dsq';
  if (t === 'W' || t === 'F') return 'dns';
  if (t === 'N') return 'nc';
  return 'dnf';
}

function result(r: JolpicaResult): SeasonResult {
  const outcome = classifyResult(r);
  return {
    pos: outcome === 'finished' ? Number(r.positionText) : undefined,
    text: r.positionText,
    outcome,
    points: Number(r.points) || 0,
    grid: Number(r.grid) || undefined,
    team: r.Constructor.constructorId,
    fastestLap: r.FastestLap?.rank === '1' || undefined,
  };
}

/** Qualifying positions, and how far each driver got: Q1 only, Q2 or Q3. */
function qualifying_(list: JolpicaQualifying[]): NonNullable<SeasonRound['quali']> {
  const out: NonNullable<SeasonRound['quali']> = {};
  for (const q of list) {
    const pos = Number(q.position);
    if (!pos) continue;
    out[q.Driver.driverId] = { pos, reached: q.Q3 ? 3 : q.Q2 ? 2 : 1 };
  }
  return out;
}

const colour = (team: string) => {
  const c = teamColourOf(team);
  return c ? `#${c}` : undefined;
};

export function normalizeSeason(
  year: number,
  schedule: JolpicaRace[],
  results: JolpicaRace[],
  sprints: (JolpicaRace & { SprintResults?: JolpicaResult[] })[],
  qualifying: (JolpicaRace & { QualifyingResults?: JolpicaQualifying[] })[],
): SeasonResponse {
  const drivers = new Map<string, SeasonResponse['drivers'][number]>();
  const teams = new Map<string, SeasonResponse['teams'][number]>();
  const byRound = <T extends JolpicaRace>(list: T[]) => new Map(list.map((r) => [r.round, r]));
  const res = byRound(results);
  const spr = byRound(sprints);
  const qua = byRound(qualifying);
  const note = (r: JolpicaResult) => {
    const team = r.Constructor.constructorId;
    drivers.set(r.Driver.driverId, {
      id: r.Driver.driverId,
      name: `${r.Driver.givenName} ${r.Driver.familyName}`,
      code: tla(r.Driver),
      team,
      color: colour(team),
      number: r.number || r.Driver.permanentNumber,
      nationality: r.Driver.nationality,
    });
    teams.set(team, {
      id: team,
      name: r.Constructor.name,
      color: colour(team),
      nationality: r.Constructor.nationality,
    });
  };

  const rounds: SeasonRound[] = (schedule.length ? schedule : results).map((race) => {
    const raceResults = res.get(race.round)?.Results ?? [];
    const sprintResults = spr.get(race.round)?.SprintResults ?? [];
    const quali = qua.get(race.round)?.QualifyingResults ?? [];
    for (const r of [...raceResults, ...sprintResults]) note(r);
    const map = (list: JolpicaResult[]) =>
      Object.fromEntries(list.map((r) => [r.Driver.driverId, result(r)]));
    const race_ = map(raceResults);
    const sprint = sprintResults.length ? map(sprintResults) : undefined;
    const at = (list: JolpicaResult[], pos: number) =>
      list.find((r) => r.positionText === String(pos))?.Driver.driverId;
    return {
      round: Number(race.round),
      name: race.raceName,
      country: race.Circuit.Location.country,
      date: race.date,
      pole:
        quali.find((q) => q.position === '1')?.Driver.driverId ??
        raceResults.find((r) => r.grid === '1')?.Driver.driverId,
      sprintPole: sprintResults.find((r) => r.grid === '1')?.Driver.driverId,
      sprintWinner: at(sprintResults, 1),
      podium: [1, 2, 3].map((p) => at(raceResults, p)).filter((d): d is string => Boolean(d)),
      fastestLap: raceResults.find((r) => r.FastestLap?.rank === '1')?.Driver.driverId,
      race: race_,
      sprint,
      quali: quali.length ? qualifying_(quali) : undefined,
    };
  });
  return { year, rounds, drivers: [...drivers.values()], teams: [...teams.values()] };
}

export function registerSeason(app: FastifyInstance, jolpica: Jolpica): void {
  app.get<{ Params: { year: string } }>('/api/season/:year', async (req, reply) => {
    const year = Number(req.params.year);
    if (!Number.isInteger(year) || year < 1950 || year > 2100)
      return reply.code(400).send({ error: 'invalid year' });
    const [schedule, results, sprints, qualifying] = await Promise.all([
      jolpica.schedule(year),
      jolpica.seasonResults(year),
      jolpica.seasonSprints(year),
      jolpica.seasonQualifying(year),
    ]);
    reply.header('cache-control', 'public, max-age=900');
    return normalizeSeason(year, schedule, results, sprints, qualifying);
  });
}
