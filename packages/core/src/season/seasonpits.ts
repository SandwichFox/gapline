// A season's pit stops: the fastest, and how quick and how steady each team was. Jolpica's times run
// from pit entry to exit, and pit lanes differ in length from track to track, so a stop is judged
// against the median stop of its own race, the quickest stops included. Teams are ranked by their
// median stop too, as a few slow stops would pull an average. The time standing in the box is the
// same on every track: DHL's where it has the race, otherwise OpenF1's.

import type { PitStanding, PitStopsResponse, SeasonResponse } from '../protocol/api';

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
  /** Seconds standing in the box (OpenF1, 2025 on). */
  stationary?: number;
}

/** A stop's time standing in the box. */
export interface StandingStop {
  round: number;
  name: string;
  driver: string;
  team: string;
  /** Missing in DHL's times before 2019. */
  lap?: number;
  stationary: number;
  /** Seconds in the pit lane, where Jolpica has the same stop. */
  duration?: number;
  irregular?: true;
  /** DHL's video of the race's fastest stop. */
  video?: PitStanding['video'];
}

/** A team's time standing in the box, where it is known. */
export interface TeamStationary {
  id: string;
  stops: number;
  median: number;
  mean: number;
  best: StandingStop;
  /** Stops over the slow mark (a problem at the stop), left out of the median and mean. */
  slow: number;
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
  /** Time standing in the box, where OpenF1 has it: comparable from track to track. */
  stationary?: {
    count: number;
    /** Quickest first, irregular stops left out. */
    fastest: StandingStop[];
    /** Quickest on average first (OpenF1 gives tenths, so medians often tie). */
    teams: TeamStationary[];
    /** Each race's quickest, by round. */
    rounds: Record<number, StandingStop>;
    /** Whether any of it is DHL's: then in hundredths. */
    dhl: boolean;
  };
  /** Each race's median and fastest stop. */
  rounds: { round: number; name: string; median: number; fastest: SeasonPitStop; stops: number }[];
}

/** Seconds in the pit lane beyond which a stop cannot have been a routine one (a red flag). */
const MAX_STOP = 120;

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
  /** Seconds standing still beyond which a stop went wrong. */
  slowMark = 5,
): SeasonPitStats {
  const rounds = new Map(season.rounds.map((r) => [r.round, r]));
  const teamOf = (round: number, driver: string) =>
    rounds.get(round)?.race[driver]?.team ?? season.drivers.find((d) => d.id === driver)?.team ?? '';
  const all: SeasonPitStop[] = [];
  const standing: StandingStop[] = [];
  let fromDhl = false;
  const perRound: SeasonPitStats['rounds'] = [];
  let excluded = 0;
  for (const r of pits.rounds) {
    // Cars held in the pit lane under a red flag show up as stops of half an hour or more; when most
    // of the field was held they would make the median, so they go before it is taken.
    const plausible = r.stops.filter((s) => s.duration <= MAX_STOP);
    excluded += r.stops.length - plausible.length;
    const mid = plausible.length ? median(plausible.map((s) => s.duration)) : 0;
    const name = rounds.get(r.round)?.name ?? String(r.round);
    const kept: SeasonPitStop[] = [];
    for (const s of plausible) {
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
        ...(s.stationary ? { stationary: s.stationary } : {}),
      });
    }
    if (r.dhl?.length) {
      fromDhl = true;
      for (const d of r.dhl) {
        const same =
          d.lap === undefined ? undefined : kept.find((s) => s.driver === d.driver && s.lap === d.lap);
        standing.push({
          round: r.round,
          name,
          driver: d.driver,
          team: teamOf(r.round, d.driver),
          ...(d.lap !== undefined ? { lap: d.lap } : {}),
          stationary: d.stationary,
          ...(same ? { duration: same.duration } : {}),
          ...(d.irregular ? { irregular: true as const } : {}),
          ...(d.video ? { video: d.video } : {}),
        });
      }
    } else
      for (const s of kept)
        if (s.stationary !== undefined)
          standing.push({
            round: s.round,
            name,
            driver: s.driver,
            team: s.team,
            lap: s.lap,
            stationary: s.stationary,
            duration: s.duration,
          });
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
    stationary: stationaryStats(standing, fromDhl, top, slowMark),
    rounds: perRound,
  };
}

function stationaryStats(
  timed: StandingStop[],
  dhl: boolean,
  top: number,
  slowMark: number,
): SeasonPitStats['stationary'] {
  if (!timed.length) return undefined;
  const byTeam = new Map<string, StandingStop[]>();
  for (const s of timed) byTeam.set(s.team, [...(byTeam.get(s.team) ?? []), s]);
  const teams = [...byTeam.entries()]
    .filter(([id]) => id)
    .flatMap(([id, list]) => {
      const clean = list.filter((s) => s.stationary <= slowMark).map((s) => s.stationary);
      if (!clean.length) return [];
      const best = list.reduce((a, b) => (b.stationary < a.stationary ? b : a));
      return [
        {
          id,
          stops: list.length,
          median: median(clean),
          mean: clean.reduce((a, b) => a + b, 0) / clean.length,
          best,
          slow: list.length - clean.length,
        },
      ];
    })
    .sort((a, b) => a.mean - b.mean || a.median - b.median);
  const regular = timed.filter((s) => !s.irregular).sort((a, b) => a.stationary - b.stationary);
  const rounds: Record<number, StandingStop> = {};
  for (const s of regular) rounds[s.round] ??= s;
  return { count: timed.length, fastest: regular.slice(0, top), teams, rounds, dhl };
}
