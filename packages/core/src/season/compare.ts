// Two drivers' seasons side by side, and how consistently everyone finished and qualified: the
// head-to-head and consistency pages, computed from a season's results (see season.ts).

import type { SeasonResponse, SeasonResult } from '../protocol/api';
import { headToHead, type HeadToHead } from './profile';

/** A driver's season in the figures the head-to-head compares. */
export interface DriverSeason {
  id: string;
  points: number;
  /** Grands Prix with a result. */
  races: number;
  wins: number;
  podiums: number;
  poles: number;
  pointsFinishes: number;
  dnfs: number;
  fastestLaps: number;
  bestFinish?: number;
  avgFinish?: number;
  /** Times through to Q3. */
  q3: number;
  bestQuali?: number;
  avgQuali?: number;
  sprintPoints: number;
  sprintWins: number;
  sprintPodiums: number;
}

export interface Comparison {
  a: DriverSeason;
  b: DriverSeason;
  /** The weekends both raced, whichever teams they drove for. */
  h2h: HeadToHead;
  /** Ahead in qualifying, in the weekends both qualified. */
  quali: [number, number];
  /** Points after each raced round, and a's lead over b. */
  gap: { round: number; a: number; b: number; gap: number }[];
}

const hasRace = (r: SeasonResponse['rounds'][number]) => Object.keys(r.race).length > 0;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined);
const best = (xs: number[]) => (xs.length ? Math.min(...xs) : undefined);

export function driverSeason(season: SeasonResponse, id: string): DriverSeason {
  const finishes: number[] = [];
  const grids: number[] = [];
  const s: DriverSeason = {
    id,
    points: 0,
    races: 0,
    wins: 0,
    podiums: 0,
    poles: 0,
    pointsFinishes: 0,
    dnfs: 0,
    fastestLaps: 0,
    q3: 0,
    sprintPoints: 0,
    sprintWins: 0,
    sprintPodiums: 0,
  };
  for (const r of season.rounds) {
    const race = r.race[id];
    if (race) {
      s.races++;
      s.points += race.points;
      if (race.pos === 1) s.wins++;
      if (race.pos !== undefined && race.pos <= 3) s.podiums++;
      if (race.points > 0) s.pointsFinishes++;
      if (race.outcome === 'dnf') s.dnfs++;
      if (race.fastestLap) s.fastestLaps++;
      if (race.pos !== undefined) finishes.push(race.pos);
    }
    if (r.pole === id) s.poles++;
    const sprint = r.sprint?.[id];
    if (sprint) {
      s.points += sprint.points;
      s.sprintPoints += sprint.points;
      if (sprint.pos === 1) s.sprintWins++;
      if (sprint.pos !== undefined && sprint.pos <= 3) s.sprintPodiums++;
    }
    const q = r.quali?.[id];
    if (q) {
      grids.push(q.pos);
      if (q.reached === 3) s.q3++;
    }
  }
  s.bestFinish = best(finishes);
  s.avgFinish = mean(finishes);
  s.bestQuali = best(grids);
  s.avgQuali = mean(grids);
  return s;
}

export function compareDrivers(season: SeasonResponse, a: string, b: string): Comparison {
  const quali: [number, number] = [0, 0];
  for (const r of season.rounds) {
    const qa = r.quali?.[a];
    const qb = r.quali?.[b];
    if (!qa || !qb) continue;
    if (qa.pos < qb.pos) quali[0]++;
    else if (qb.pos < qa.pos) quali[1]++;
  }
  const weekend = (r: SeasonResponse['rounds'][number], id: string) =>
    (r.race[id]?.points ?? 0) + (r.sprint?.[id]?.points ?? 0);
  let pa = 0;
  let pb = 0;
  const gap = season.rounds.filter(hasRace).map((r) => {
    pa += weekend(r, a);
    pb += weekend(r, b);
    return { round: r.round, a: pa, b: pb, gap: pa - pb };
  });
  return {
    a: driverSeason(season, a),
    b: driverSeason(season, b),
    h2h: headToHead(season, a, b),
    quali,
    gap,
  };
}

export type SpreadKind = 'race' | 'sprint' | 'quali';

export interface PositionSpread {
  id: string;
  /** How often in each position, index 0 = first, as long as the largest field. */
  counts: number[];
  /** Sessions without a classified position (retired, withdrawn, disqualified…). */
  out: number;
  /** Sessions taken part in. */
  sessions: number;
  avg?: number;
  /** Standard deviation of the positions: lower is more consistent. */
  spread?: number;
}

function positionsOf(season: SeasonResponse, kind: SpreadKind) {
  const out = new Map<string, (number | undefined)[]>();
  const add = (id: string, pos?: number) => out.set(id, [...(out.get(id) ?? []), pos]);
  for (const r of season.rounds) {
    if (kind === 'quali') for (const [id, q] of Object.entries(r.quali ?? {})) add(id, q.pos);
    else
      for (const [id, res] of Object.entries<SeasonResult>((kind === 'race' ? r.race : r.sprint) ?? {}))
        add(id, res.pos);
  }
  return out;
}

/** Everyone's finishing (or qualifying) positions over the season, most consistent first by average. */
export function positionSpread(
  season: SeasonResponse,
  kind: SpreadKind,
): { field: number; rows: PositionSpread[] } {
  const all = positionsOf(season, kind);
  let field = 0;
  for (const list of all.values()) for (const p of list) if (p) field = Math.max(field, p);
  const rows = [...all.entries()].map(([id, list]) => {
    const placed = list.filter((p): p is number => p !== undefined);
    const counts = Array.from({ length: field }, () => 0);
    for (const p of placed) counts[p - 1]!++;
    const avg = mean(placed);
    const spread = avg === undefined ? undefined : Math.sqrt(mean(placed.map((p) => (p - avg) ** 2)) ?? 0);
    return { id, counts, out: list.length - placed.length, sessions: list.length, avg, spread };
  });
  rows.sort((x, y) => (x.avg ?? Infinity) - (y.avg ?? Infinity) || y.sessions - x.sessions);
  return { field, rows };
}

/**
 * How many drivers usually reach Q3 and Q2: the cut-off lines on the qualifying distribution. None
 * for seasons whose qualifying had no knockout parts.
 */
export function qualiCutoffs(season: SeasonResponse): { q3?: number; q2?: number } {
  const usual = (counts: number[]) => {
    const tally = new Map<number, number>();
    for (const c of counts) if (c) tally.set(c, (tally.get(c) ?? 0) + 1);
    return [...tally.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0])[0]?.[0];
  };
  const q3: number[] = [];
  const q2: number[] = [];
  for (const r of season.rounds) {
    const list = Object.values(r.quali ?? {});
    if (!list.length) continue;
    q3.push(list.filter((q) => q.reached === 3).length);
    q2.push(list.filter((q) => q.reached >= 2).length);
  }
  return { q3: usual(q3), q2: usual(q2) };
}
