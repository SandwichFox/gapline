// The championship fight: who can still win it with the points left, whether it is decided, and
// what the leader needs to clinch it at the next race.

import type { ScheduleRound, StandingRow } from '../protocol/api';

/** Points for places 1–10 in a Grand Prix, and 1–8 in a sprint. */
export const RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

export interface TitleEntry {
  name: string;
  code?: string;
  team?: string;
  color?: string;
  points: number;
  wins: number;
}

/** What one driver (or team) can still score: so many races and sprints at most points each. */
export interface PointsLeft {
  races: number;
  sprints: number;
}

export interface TitleCase {
  /** The leader's place at the next race (11: outside the points). */
  place: number;
  /** For each rival still in it: the best place they may finish for the title to be decided (11: none). */
  rivals: { code: string; worst: number }[];
}

export interface TitleFight {
  /** Points one driver can still win. */
  available: number;
  /** Decided: nobody can catch the leader any more. */
  champion?: TitleEntry;
  /** Those who can still win it, the leader first, with the most they can reach. */
  contenders: (TitleEntry & { max: number; behind: number })[];
  /**
   * Whether the leader can clinch it at the next race (a Grand Prix weekend without a sprint), and
   * how: for each place the leader may finish, where each rival must finish at best.
   */
  next?: { cases: TitleCase[] };
}

const maxPoints = (left: PointsLeft, race: number, sprint: number) =>
  left.races * race + left.sprints * sprint;

/**
 * Who can still win the title with `left` to come, a race worth `race` points at most and a sprint
 * `sprint` (a team's: both its cars). On equal points the most wins decide, so a rival who can
 * only draw level is still counted in it.
 */
export function titleFight(
  entries: readonly TitleEntry[],
  left: PointsLeft,
  race = RACE_POINTS[0]!,
  sprint = SPRINT_POINTS[0]!,
): TitleFight {
  const sorted = [...entries].sort((a, b) => b.points - a.points || b.wins - a.wins);
  const leader = sorted[0];
  const available = maxPoints(left, race, sprint);
  if (!leader) return { available, contenders: [] };
  const contenders = sorted
    .filter((e) => e === leader || e.points + available >= leader.points)
    .map((e) => ({ ...e, max: e.points + available, behind: leader.points - e.points }));
  if (contenders.length === 1) return { available, champion: leader, contenders };

  // The next race alone (no sprint that weekend): the leader clinches if, after it, every rival
  // is more than the points left behind.
  let next: TitleFight['next'];
  if (left.races >= 1 && race === RACE_POINTS[0] && left.sprints === 0) {
    const after = maxPoints({ races: left.races - 1, sprints: 0 }, race, sprint);
    const cases: TitleCase[] = [];
    for (let place = 1; place <= 11; place++) {
      const mine = RACE_POINTS[place - 1] ?? 0;
      const rivals: TitleCase['rivals'] = [];
      let possible = true;
      for (const c of contenders.slice(1)) {
        // The most this rival may score: then still more than `after` behind.
        const allowed = mine + (leader.points - c.points) - after - 1;
        if (allowed < 0) {
          possible = false;
          break;
        }
        const worst = RACE_POINTS.findIndex((p) => p <= allowed);
        rivals.push({ code: c.code ?? c.name, worst: worst < 0 ? 11 : worst + 1 });
      }
      if (!possible) break;
      cases.push({ place, rivals });
    }
    if (cases.length) next = { cases };
  }
  return { available, contenders, next };
}

/** What is left after the standings' round: the Grands Prix and sprints of the later rounds. */
export function pointsLeft(rounds: readonly ScheduleRound[], after: number): PointsLeft {
  const later = rounds.filter((r) => r.round > after);
  return {
    races: later.filter((r) => r.sessions.some((s) => s.kind === 'race')).length,
    sprints: later.filter((r) => r.sessions.some((s) => s.kind === 'sprint')).length,
  };
}

/** Standings rows as title entries. */
export const titleEntries = (rows: readonly StandingRow[]): TitleEntry[] =>
  rows.map((r) => ({
    name: r.name,
    code: r.code,
    team: r.team,
    color: r.color,
    points: r.points,
    wins: r.wins,
  }));
