// A season's pit stops: the fastest, and how quick and how steady each team was. Jolpica's times run
// from pit entry to exit, and pit lanes differ in length from track to track, so a stop is judged
// against the median stop of its own race, the quickest stops included. Teams are ranked by their
// median stop too, as a few slow stops would pull an average.

import type { PitStopsResponse, SeasonResponse } from './api';

export interface SeasonPitStop {
  round: number;
  name: string;
  driver: string;
  team: string;
  lap: number;
  /** Seconds in the pit lane. */
  duration: number;
  /** Against the race's median stop: negative is quicker. */
  delta: number;
}

export interface TeamPitSeason {
  id: string;
  stops: number;
  /** The team's median stop against each race's median, in seconds: negative is quicker. */
  delta: number;
  /** Standard deviation of those deltas: lower is steadier. */
  spread: number;
  /** Its quickest stop against the race's median. */
  best: SeasonPitStop;
}

export interface SeasonPitStats {
  /** Stops counted. */
  count: number;
  /** Stops left out as too long to be routine (red flags, repairs, penalties served). */
  excluded: number;
  /** Quickest against their race's median first. */
  fastest: SeasonPitStop[];
  /** Quickest first. */
  teams: TeamPitSeason[];
  /** Each race's median and fastest stop. */
  rounds: { round: number; name: string; median: number; fastest: SeasonPitStop; stops: number }[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * @param limit Longer stops are left out: anything over the race's median plus `limit` seconds, so a
 * stop served under a red flag or for repairs does not count.
 */
export function seasonPitStops(
  season: SeasonResponse,
  pits: PitStopsResponse,
  limit = 15,
  top = 10,
): SeasonPitStats {
  const rounds = new Map(season.rounds.map((r) => [r.round, r]));
  const teamOf = (round: number, driver: string) =>
    rounds.get(round)?.race[driver]?.team ?? season.drivers.find((d) => d.id === driver)?.team ?? '';
  const all: SeasonPitStop[] = [];
  const perRound: SeasonPitStats['rounds'] = [];
  let excluded = 0;
  for (const r of pits.rounds) {
    if (!r.stops.length) continue;
    const mid = median(r.stops.map((s) => s.duration));
    const name = rounds.get(r.round)?.name ?? String(r.round);
    const kept: SeasonPitStop[] = [];
    for (const s of r.stops) {
      if (s.duration > mid + limit) {
        excluded++;
        continue;
      }
      kept.push({
        round: r.round,
        name,
        driver: s.driver,
        team: teamOf(r.round, s.driver),
        lap: s.lap,
        duration: s.duration,
        delta: s.duration - mid,
      });
    }
    if (!kept.length) continue;
    // The median again without the outliers, so they do not pull it.
    const m = median(kept.map((s) => s.duration));
    for (const s of kept) s.delta = s.duration - m;
    all.push(...kept);
    const fastest = kept.reduce((a, b) => (b.duration < a.duration ? b : a));
    perRound.push({ round: r.round, name, median: m, fastest, stops: kept.length });
  }

  const byTeam = new Map<string, SeasonPitStop[]>();
  for (const s of all) byTeam.set(s.team, [...(byTeam.get(s.team) ?? []), s]);
  const teams = [...byTeam.entries()]
    .filter(([id]) => id)
    .map(([id, list]) => {
      const mean = list.reduce((a, s) => a + s.delta, 0) / list.length;
      const spread = Math.sqrt(list.reduce((a, s) => a + (s.delta - mean) ** 2, 0) / list.length);
      const best = list.reduce((a, b) => (b.delta < a.delta ? b : a));
      return { id, stops: list.length, delta: median(list.map((s) => s.delta)), spread, best };
    })
    .sort((a, b) => a.delta - b.delta);

  return {
    count: all.length,
    excluded,
    fastest: [...all].sort((a, b) => a.delta - b.delta || a.duration - b.duration).slice(0, top),
    teams,
    rounds: perRound,
  };
}
