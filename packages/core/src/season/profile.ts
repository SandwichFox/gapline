// A driver's or a team's season on one page: where they stand, their figures, their weekend by
// weekend, how they compare with their teammate, and their points as the season went on. All of it
// computed from a season's results (see season.ts).

import type { SeasonResponse, SeasonResult } from '../protocol/api';
import { seasonStats, standingsProgression, type SeasonStats, type StandingsBy } from './season';

/** One weekend for a driver; a weekend still to come has no results. */
export interface ProfileRound {
  round: number;
  name: string;
  country?: string;
  date: string;
  race?: SeasonResult;
  sprint?: SeasonResult;
  pole: boolean;
  /** No race result yet. */
  upcoming: boolean;
}

/** Where someone stands: position and points, and the gap to the one ahead or, as leader, behind. */
export interface Standing {
  position?: number;
  points: number;
  /** Who is ahead (or, as leader, second) and by how many points. */
  rival?: { id: string; gap: number };
  /** Points behind the leader (0 as leader). */
  behindLeader: number;
}

export interface HeadToHead {
  /** Ahead in the Grand Prix result (a classified finish beats none). */
  race: [number, number];
  /** Ahead on the starting grid. */
  grid: [number, number];
  /** Points in the weekends both raced, sprints included. */
  points: [number, number];
  /** Weekends both raced. */
  weekends: number;
}

export interface DriverProfile {
  id: string;
  /** The team of the latest race. */
  team: string;
  standing: Standing;
  stats: SeasonStats;
  rounds: ProfileRound[];
  /** Points after each raced round. */
  cumulative: { round: number; points: number }[];
  teamPoints: number;
  /** Share of the team's points, 0–1. */
  teamShare: number;
  /** The driver who raced alongside them most, and how the two compare. */
  teammate?: { id: string; points: number; h2h: HeadToHead };
}

export interface TeamDriver {
  id: string;
  points: number;
  /** Grands Prix for this team. */
  races: number;
  share: number;
}

export interface TeamRound {
  round: number;
  name: string;
  country?: string;
  date: string;
  /** This team's cars, best finish first. */
  results: { driver: string; race?: SeasonResult; sprint?: SeasonResult }[];
  points: number;
  upcoming: boolean;
}

export interface TeamProfile {
  id: string;
  standing: Standing;
  stats: SeasonStats;
  /** Grand Prix one-two finishes. */
  oneTwos: number;
  drivers: TeamDriver[];
  rounds: TeamRound[];
  cumulative: { round: number; points: number }[];
  /** The two drivers who raced for the team most, and how they compare. */
  h2h?: { a: string; b: string; result: HeadToHead };
}

const hasRace = (r: SeasonResponse['rounds'][number]) => Object.keys(r.race).length > 0;

function standingOf(season: SeasonResponse, by: StandingsBy, id: string): Standing {
  const p = standingsProgression(season, by);
  const last = (x: string) => p.points[x]?.at(-1) ?? 0;
  const order = p.ids;
  const i = order.indexOf(id);
  const points = last(id);
  if (i < 0) return { points, behindLeader: order[0] ? last(order[0]) : 0 };
  const rivalId = i === 0 ? order[1] : order[i - 1];
  return {
    position: p.positions[id]?.at(-1),
    points,
    rival: rivalId ? { id: rivalId, gap: Math.abs(points - last(rivalId)) } : undefined,
    behindLeader: last(order[0]!) - points,
  };
}

const emptyStats = (id: string): SeasonStats => ({
  id,
  points: 0,
  starts: 0,
  wins: 0,
  podiums: 0,
  poles: 0,
  pointsFinishes: 0,
  dnfs: 0,
  fastestLaps: 0,
  sprintWins: 0,
});

/** Lower is better; no classified finish ranks last. */
const finishRank = (r?: SeasonResult) => r?.pos ?? Infinity;

/** How two drivers compared in the weekends they both raced (on the same team, if `team` is given). */
export function headToHead(season: SeasonResponse, a: string, b: string, team?: string): HeadToHead {
  const h: HeadToHead = { race: [0, 0], grid: [0, 0], points: [0, 0], weekends: 0 };
  for (const r of season.rounds) {
    const ra = r.race[a];
    const rb = r.race[b];
    if (!ra || !rb || (team && (ra.team !== team || rb.team !== team))) continue;
    h.weekends++;
    const fa = finishRank(ra);
    const fb = finishRank(rb);
    if (fa < fb) h.race[0]++;
    else if (fb < fa) h.race[1]++;
    if (ra.grid && rb.grid) {
      if (ra.grid < rb.grid) h.grid[0]++;
      else if (rb.grid < ra.grid) h.grid[1]++;
    }
    h.points[0] += ra.points + (r.sprint?.[a]?.points ?? 0);
    h.points[1] += rb.points + (r.sprint?.[b]?.points ?? 0);
  }
  return h;
}

/** Each weekend's points added up, raced rounds only. */
function cumulate(season: SeasonResponse, pointsAt: (r: SeasonResponse['rounds'][number]) => number) {
  let sum = 0;
  return season.rounds.filter(hasRace).map((r) => ({ round: r.round, points: (sum += pointsAt(r)) }));
}

export function driverProfile(season: SeasonResponse, id: string): DriverProfile | undefined {
  const driver = season.drivers.find((d) => d.id === id);
  if (!driver) return undefined;
  const team = driver.team;
  const stats = seasonStats(season, 'driver').find((s) => s.id === id) ?? emptyStats(id);
  const teamPoints = seasonStats(season, 'team').find((s) => s.id === team)?.points ?? 0;

  const rounds: ProfileRound[] = season.rounds.map((r) => ({
    round: r.round,
    name: r.name,
    country: r.country,
    date: r.date,
    race: r.race[id],
    sprint: r.sprint?.[id],
    pole: r.pole === id,
    upcoming: !hasRace(r),
  }));

  // Points scored for the current team: a driver who changed teams counts only what they brought it.
  let forTeam = 0;
  for (const r of season.rounds) {
    if (r.race[id]?.team === team) forTeam += r.race[id]!.points;
    if (r.sprint?.[id]?.team === team) forTeam += r.sprint[id]!.points;
  }

  // The teammate: whoever shared the garage most often.
  const shared = new Map<string, number>();
  for (const r of season.rounds) {
    const mine = r.race[id];
    if (!mine) continue;
    for (const [other, res] of Object.entries(r.race))
      if (other !== id && res.team === mine.team) shared.set(other, (shared.get(other) ?? 0) + 1);
  }
  const mate = [...shared.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
  const mateTeam = mate
    ? season.rounds.find((r) => r.race[id] && r.race[mate]?.team === r.race[id]!.team)?.race[id]?.team
    : undefined;

  return {
    id,
    team,
    standing: standingOf(season, 'driver', id),
    stats,
    rounds,
    cumulative: cumulate(season, (r) => (r.race[id]?.points ?? 0) + (r.sprint?.[id]?.points ?? 0)),
    teamPoints,
    teamShare: teamPoints ? forTeam / teamPoints : 0,
    teammate: mate
      ? {
          id: mate,
          points: seasonStats(season, 'driver').find((s) => s.id === mate)?.points ?? 0,
          h2h: headToHead(season, id, mate, mateTeam),
        }
      : undefined,
  };
}

export function teamProfile(season: SeasonResponse, id: string): TeamProfile | undefined {
  if (!season.teams.some((t) => t.id === id)) return undefined;
  const stats = seasonStats(season, 'team').find((s) => s.id === id) ?? emptyStats(id);

  const drivers = new Map<string, TeamDriver>();
  let oneTwos = 0;
  const rounds: TeamRound[] = season.rounds.map((r) => {
    const ids = new Set<string>();
    let points = 0;
    for (const results of [r.race, r.sprint ?? {}])
      for (const [driver, res] of Object.entries(results)) {
        if (res.team !== id) continue;
        ids.add(driver);
        points += res.points;
        const d = drivers.get(driver) ?? { id: driver, points: 0, races: 0, share: 0 };
        d.points += res.points;
        if (results === r.race) d.races++;
        drivers.set(driver, d);
      }
    const results = [...ids]
      .map((driver) => ({ driver, race: r.race[driver], sprint: r.sprint?.[driver] }))
      .sort((x, y) => finishRank(x.race) - finishRank(y.race));
    const top = results.map((x) => x.race?.pos);
    if (top.includes(1) && top.includes(2)) oneTwos++;
    return {
      round: r.round,
      name: r.name,
      country: r.country,
      date: r.date,
      results,
      points,
      upcoming: !hasRace(r),
    };
  });

  const list = [...drivers.values()]
    .map((d) => ({ ...d, share: stats.points ? d.points / stats.points : 0 }))
    .sort((a, b) => b.races - a.races || b.points - a.points);
  const [a, b] = list;
  return {
    id,
    standing: standingOf(season, 'team', id),
    stats,
    oneTwos,
    drivers: [...list].sort((x, y) => y.points - x.points),
    rounds,
    cumulative: cumulate(season, (r) =>
      [...Object.values(r.race), ...Object.values(r.sprint ?? {})]
        .filter((res) => res.team === id)
        .reduce((s, res) => s + res.points, 0),
    ),
    h2h: a && b ? { a: a.id, b: b.id, result: headToHead(season, a.id, b.id, id) } : undefined,
  };
}

/** Everyone in championship order, with their standing: for the driver and team overviews. */
export function championshipOrder(
  season: SeasonResponse,
  by: StandingsBy,
): { id: string; position?: number; points: number }[] {
  const p = standingsProgression(season, by);
  const ids = by === 'driver' ? season.drivers.map((d) => d.id) : season.teams.map((t) => t.id);
  const ranked = p.ids.filter((x) => ids.includes(x));
  // Entrants without a result yet (a season not started) keep the order they came in.
  const rest = ids.filter((x) => !ranked.includes(x));
  return [...ranked, ...rest].map((x) => ({
    id: x,
    position: p.positions[x]?.at(-1),
    points: p.points[x]?.at(-1) ?? 0,
  }));
}
