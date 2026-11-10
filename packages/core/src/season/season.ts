// A season's championship computed from its results: how the standings evolved round by round,
// each driver's or team's share of the points, their statistics, and how often they finished where.

import type { SeasonResponse, SeasonResult, SeasonRound } from '../protocol/api';

export type StandingsBy = 'driver' | 'team';

/** The rounds that have a race result. */
const raced = (s: SeasonResponse) => s.rounds.filter((r) => Object.keys(r.race).length > 0);

function entries(round: SeasonRound, by: StandingsBy, sprint = true): [string, SeasonResult][] {
  const out: [string, SeasonResult][] = [];
  for (const results of [round.race, ...(sprint && round.sprint ? [round.sprint] : [])])
    for (const [driver, r] of Object.entries(results)) out.push([by === 'driver' ? driver : r.team, r]);
  return out;
}

export interface Progression {
  rounds: number[];
  ids: string[];
  /** Points after each round. */
  points: Record<string, number[]>;
  /** Championship position after each round. */
  positions: Record<string, number[]>;
}

/**
 * The standings after every round. Ties go by countback, as in the official rules: most wins, then
 * most second places, and so on, counting Grand Prix results only.
 */
export function standingsProgression(s: SeasonResponse, by: StandingsBy): Progression {
  const rounds = raced(s);
  const ids = new Set<string>();
  for (const r of rounds) for (const [id] of entries(r, by)) ids.add(id);
  const total = new Map<string, number>();
  const finishes = new Map<string, number[]>();
  const points: Record<string, number[]> = {};
  const positions: Record<string, number[]> = {};
  for (const id of ids) {
    points[id] = [];
    positions[id] = [];
  }
  for (const r of rounds) {
    for (const [id, res] of entries(r, by)) total.set(id, (total.get(id) ?? 0) + res.points);
    for (const [id, res] of entries(r, by, false)) {
      if (res.pos === undefined) continue;
      const counts = finishes.get(id) ?? [];
      counts[res.pos - 1] = (counts[res.pos - 1] ?? 0) + 1;
      finishes.set(id, counts);
    }
    const order = [...ids].sort((a, b) => {
      const d = (total.get(b) ?? 0) - (total.get(a) ?? 0);
      if (d) return d;
      const fa = finishes.get(a) ?? [];
      const fb = finishes.get(b) ?? [];
      for (let i = 0; i < Math.max(fa.length, fb.length); i++) {
        const c = (fb[i] ?? 0) - (fa[i] ?? 0);
        if (c) return c;
      }
      return 0;
    });
    order.forEach((id, i) => {
      points[id]!.push(total.get(id) ?? 0);
      positions[id]!.push(i + 1);
    });
  }
  const final = (id: string) => positions[id]!.at(-1) ?? Infinity;
  return {
    rounds: rounds.map((r) => r.round),
    ids: [...ids].sort((a, b) => final(a) - final(b)),
    points,
    positions,
  };
}

/** Everyone's share of all points scored so far, largest first. */
export function pointShare(
  s: SeasonResponse,
  by: StandingsBy,
): { id: string; points: number; share: number }[] {
  const total = new Map<string, number>();
  for (const r of raced(s))
    for (const [id, res] of entries(r, by)) total.set(id, (total.get(id) ?? 0) + res.points);
  const sum = [...total.values()].reduce((a, b) => a + b, 0);
  return [...total.entries()]
    .map(([id, points]) => ({ id, points, share: sum ? points / sum : 0 }))
    .sort((a, b) => b.points - a.points);
}

export interface SeasonStats {
  id: string;
  points: number;
  /** Grands Prix started (a team counts once per round). */
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  /** Grand Prix finishes in the points. */
  pointsFinishes: number;
  dnfs: number;
  fastestLaps: number;
  sprintWins: number;
  bestFinish?: number;
  /** Average classified Grand Prix finish. */
  avgFinish?: number;
}

export function seasonStats(s: SeasonResponse, by: StandingsBy): SeasonStats[] {
  const stats = new Map<string, SeasonStats>();
  const get = (id: string) => {
    let x = stats.get(id);
    if (!x) {
      x = {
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
      };
      stats.set(id, x);
    }
    return x;
  };
  const finishes = new Map<string, number[]>();
  for (const r of raced(s)) {
    const started = new Set<string>();
    for (const [driver, res] of Object.entries(r.race)) {
      const id = by === 'driver' ? driver : res.team;
      const x = get(id);
      x.points += res.points;
      if (res.outcome !== 'dns' && !started.has(id)) {
        x.starts++;
        started.add(id);
      }
      if (res.pos === 1) x.wins++;
      if (res.pos !== undefined && res.pos <= 3) x.podiums++;
      if (res.points > 0) x.pointsFinishes++;
      if (res.outcome === 'dnf') x.dnfs++;
      if (res.fastestLap) x.fastestLaps++;
      if (res.pos !== undefined) {
        x.bestFinish = Math.min(x.bestFinish ?? Infinity, res.pos);
        finishes.set(id, [...(finishes.get(id) ?? []), res.pos]);
      }
      if (r.pole === driver) x.poles++;
    }
    for (const [driver, res] of Object.entries(r.sprint ?? {})) {
      const x = get(by === 'driver' ? driver : res.team);
      x.points += res.points;
      if (res.pos === 1) x.sprintWins++;
    }
  }
  for (const [id, list] of finishes) get(id).avgFinish = list.reduce((a, b) => a + b, 0) / list.length;
  return [...stats.values()].sort((a, b) => b.points - a.points);
}

/** How often each driver finished in each position (index 0 = wins), plus retirements. */
export function resultDistribution(
  s: SeasonResponse,
  opts: { sprints?: boolean } = {},
): { id: string; counts: number[]; dnf: number }[] {
  const out = new Map<string, { id: string; counts: number[]; dnf: number }>();
  for (const r of raced(s))
    for (const results of [r.race, ...(opts.sprints && r.sprint ? [r.sprint] : [])])
      for (const [driver, res] of Object.entries(results)) {
        let x = out.get(driver);
        if (!x) out.set(driver, (x = { id: driver, counts: [], dnf: 0 }));
        if (res.pos !== undefined) x.counts[res.pos - 1] = (x.counts[res.pos - 1] ?? 0) + 1;
        else if (res.outcome === 'dnf') x.dnf++;
      }
  for (const x of out.values()) x.counts = Array.from(x.counts, (c) => c ?? 0);
  return [...out.values()];
}
