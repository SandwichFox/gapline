// Jolpica (the Ergast successor): schedule, standings, results, and lap-by-lap timing for races
// back to 1996, converted into a low-fidelity timeline (no sectors, telemetry or radio).

import { formatLapTime, parseLapTime, type FeedEvent, type SessionMeta } from '@gapline/core';
import { RateLimiter, type DiskCache } from '../cache/disk-cache';
import { fetchJson } from '../http';

export const JOLPICA = 'https://api.jolpi.ca/ergast/f1';

interface MRData<T> {
  MRData: { total: string; limit: string; offset: string } & T;
}

export interface JolpicaSession {
  date: string;
  time?: string;
}

export interface JolpicaRace {
  season: string;
  round: string;
  raceName: string;
  date: string;
  time?: string;
  url?: string;
  Circuit: {
    circuitId: string;
    circuitName: string;
    Location: { lat: string; long: string; locality: string; country: string };
  };
  FirstPractice?: JolpicaSession;
  SecondPractice?: JolpicaSession;
  ThirdPractice?: JolpicaSession;
  Qualifying?: JolpicaSession;
  Sprint?: JolpicaSession;
  SprintQualifying?: JolpicaSession;
  SprintShootout?: JolpicaSession;
  Results?: JolpicaResult[];
  Laps?: { number: string; Timings: { driverId: string; position: string; time: string }[] }[];
  PitStops?: { driverId: string; lap: string; stop: string; time: string; duration: string }[];
}

export interface JolpicaDriver {
  driverId: string;
  permanentNumber?: string;
  code?: string;
  givenName: string;
  familyName: string;
  nationality?: string;
}

export interface JolpicaConstructor {
  constructorId: string;
  name: string;
  nationality?: string;
}

export interface JolpicaResult {
  number: string;
  position: string;
  positionText: string;
  points: string;
  grid: string;
  laps: string;
  status: string;
  Driver: JolpicaDriver;
  Constructor: JolpicaConstructor;
  Time?: { millis?: string; time: string };
  FastestLap?: { rank?: string; lap: string; Time?: { time: string } };
}

export interface JolpicaQualifying {
  number: string;
  position: string;
  Driver: JolpicaDriver;
  Constructor: JolpicaConstructor;
  Q1?: string;
  Q2?: string;
  Q3?: string;
}

export interface DriverStanding {
  position?: string;
  positionText: string;
  points: string;
  wins: string;
  Driver: JolpicaDriver;
  Constructors: JolpicaConstructor[];
}

export interface ConstructorStanding {
  position?: string;
  positionText: string;
  points: string;
  wins: string;
  Constructor: JolpicaConstructor;
}

/** Approximate team colours for teams of the lap-by-lap era (the live feed carries its own). */
const TEAM_COLOURS: Record<string, string> = {
  red_bull: '3671C6',
  mercedes: '27F4D2',
  ferrari: 'E8002D',
  mclaren: 'FF8000',
  aston_martin: '229971',
  alpine: 'FF87BC',
  williams: '64C4FF',
  rb: '6692FF',
  alphatauri: '5E8FAA',
  toro_rosso: '469BFF',
  sauber: '52E252',
  alfa: 'C92D4B',
  haas: 'B6BABD',
  renault: 'FFF500',
  racing_point: 'F596C8',
  force_india: 'F596C8',
  lotus_f1: 'FFB800',
  lotus_racing: '1E5631',
  team_lotus: '1E5631',
  manor: 'ED1C24',
  marussia: '6E0000',
  virgin: 'CC0000',
  caterham: '005030',
  hrt: '9C8A63',
  brawn: 'B8FD6E',
  toyota: 'CC0000',
  bmw_sauber: '6CD3BF',
  honda: 'FFFFFF',
  super_aguri: 'ED1C24',
  spyker: 'FF6600',
  midland: 'FF6600',
  jordan: 'F5D60A',
  minardi: '000000',
  jaguar: '005A2B',
  bar: 'C5C5C5',
  prost: '0000AA',
  arrows: 'FF8800',
  benetton: '00A651',
  stewart: 'FFFFFF',
  tyrrell: '0000AA',
  ligier: '0055AA',
  footwork: 'FFFFFF',
  forti: 'FFE000',
  cadillac: 'C9B977',
  audi: 'F50537',
};

export class Jolpica {
  private readonly limiter = new RateLimiter(300);

  constructor(private readonly cache: DiskCache) {}

  private get<T>(pathAndQuery: string, maxAgeMs: number): Promise<T> {
    const url = `${JOLPICA}${pathAndQuery}`;
    return this.cache.wrap(url, maxAgeMs, () => this.limiter.run(() => fetchJson<T>(url)));
  }

  async schedule(year: number): Promise<JolpicaRace[]> {
    const current = year >= new Date().getUTCFullYear();
    const data = await this.get<MRData<{ RaceTable: { Races: JolpicaRace[] } }>>(
      `/${year}.json?limit=100`,
      current ? 6 * 3600_000 : 30 * 86400_000,
    );
    return data.MRData.RaceTable.Races;
  }

  async driverStandings(year: number | 'current'): Promise<{ round?: string; standings: DriverStanding[] }> {
    const data = await this.get<
      MRData<{ StandingsTable: { StandingsLists: { round: string; DriverStandings: DriverStanding[] }[] } }>
    >(`/${year}/driverstandings.json?limit=100`, 30 * 60_000);
    const list = data.MRData.StandingsTable.StandingsLists[0];
    return { round: list?.round, standings: list?.DriverStandings ?? [] };
  }

  async constructorStandings(
    year: number | 'current',
  ): Promise<{ round?: string; standings: ConstructorStanding[] }> {
    const data = await this.get<
      MRData<{
        StandingsTable: { StandingsLists: { round: string; ConstructorStandings: ConstructorStanding[] }[] };
      }>
    >(`/${year}/constructorstandings.json?limit=100`, 30 * 60_000);
    const list = data.MRData.StandingsTable.StandingsLists[0];
    return { round: list?.round, standings: list?.ConstructorStandings ?? [] };
  }

  async results(year: number, round: number): Promise<JolpicaRace | undefined> {
    const data = await this.get<MRData<{ RaceTable: { Races: JolpicaRace[] } }>>(
      `/${year}/${round}/results.json?limit=100`,
      7 * 86400_000,
    );
    return data.MRData.RaceTable.Races[0];
  }

  /**
   * One kind of result for a whole season, a race per round. Jolpica pages by result row, so a
   * round can be split over two pages; its rows are joined.
   */
  private async seasonOf(
    year: number,
    path: 'results' | 'sprint' | 'qualifying',
    key: 'Results' | 'SprintResults' | 'QualifyingResults',
  ): Promise<JolpicaRace[]> {
    type Race = JolpicaRace & Record<string, unknown>;
    const rows = (r: Race) => (r[key] as unknown[] | undefined) ?? [];
    const current = year >= new Date().getUTCFullYear();
    const races = new Map<string, Race>();
    for (let offset = 0; ; offset += 100) {
      const data = await this.get<MRData<{ RaceTable: { Races: Race[] } }>>(
        `/${year}/${path}.json?limit=100&offset=${offset}`,
        current ? 6 * 3600_000 : 30 * 86400_000,
      );
      for (const r of data.MRData.RaceTable.Races) {
        const prev = races.get(r.round);
        if (prev) (prev as Record<string, unknown>)[key] = [...rows(prev), ...rows(r)];
        else races.set(r.round, r);
      }
      if (offset + 100 >= Number(data.MRData.total)) break;
    }
    return [...races.values()].sort((a, b) => Number(a.round) - Number(b.round));
  }

  /** All race results of a season, a race per round. */
  async seasonResults(year: number): Promise<JolpicaRace[]> {
    return this.seasonOf(year, 'results', 'Results');
  }

  async seasonSprints(year: number): Promise<(JolpicaRace & { SprintResults?: JolpicaResult[] })[]> {
    return this.seasonOf(year, 'sprint', 'SprintResults') as Promise<
      (JolpicaRace & { SprintResults?: JolpicaResult[] })[]
    >;
  }

  async seasonQualifying(
    year: number,
  ): Promise<(JolpicaRace & { QualifyingResults?: JolpicaQualifying[] })[]> {
    return this.seasonOf(year, 'qualifying', 'QualifyingResults') as Promise<
      (JolpicaRace & { QualifyingResults?: JolpicaQualifying[] })[]
    >;
  }

  async laps(year: number, round: number, onPage?: (done: number, total: number) => void) {
    const byLap = new Map<number, { driverId: string; position: string; time: string }[]>();
    for (let offset = 0; ; offset += 100) {
      const data = await this.get<MRData<{ RaceTable: { Races: JolpicaRace[] } }>>(
        `/${year}/${round}/laps.json?limit=100&offset=${offset}`,
        30 * 86400_000,
      );
      for (const lap of data.MRData.RaceTable.Races[0]?.Laps ?? []) {
        const n = Number(lap.number);
        byLap.set(n, [...(byLap.get(n) ?? []), ...lap.Timings]);
      }
      const total = Number(data.MRData.total);
      onPage?.(Math.min(offset + 100, total), total);
      if (offset + 100 >= total) break;
    }
    return [...byLap.entries()].sort((a, b) => a[0] - b[0]).map(([number, Timings]) => ({ number, Timings }));
  }

  async qualifying(year: number, round: number): Promise<JolpicaQualifying[]> {
    const data = await this.get<
      MRData<{ RaceTable: { Races: (JolpicaRace & { QualifyingResults?: JolpicaQualifying[] })[] } }>
    >(`/${year}/${round}/qualifying.json?limit=100`, 7 * 86400_000);
    return data.MRData.RaceTable.Races[0]?.QualifyingResults ?? [];
  }

  async sprint(year: number, round: number): Promise<JolpicaResult[]> {
    const data = await this.get<
      MRData<{ RaceTable: { Races: (JolpicaRace & { SprintResults?: JolpicaResult[] })[] } }>
    >(`/${year}/${round}/sprint.json?limit=100`, 7 * 86400_000);
    return data.MRData.RaceTable.Races[0]?.SprintResults ?? [];
  }

  /** A race's pit stops (from 2012); `maxAgeMs` shorter for a race just run, whose list may still grow. */
  async pitStops(year: number, round: number, maxAgeMs = 30 * 86400_000) {
    if (year < 2012) return [];
    const data = await this.get<MRData<{ RaceTable: { Races: JolpicaRace[] } }>>(
      `/${year}/${round}/pitstops.json?limit=100`,
      maxAgeMs,
    );
    return data.MRData.RaceTable.Races[0]?.PitStops ?? [];
  }
}

export function raceStart(race: { date: string; time?: string }): number {
  return Date.parse(`${race.date}T${race.time ?? '12:00:00Z'}`);
}

export function jolpicaSessionId(year: number, round: number): string {
  return `jolpica-${year}-${round}`;
}

export function parseJolpicaSessionId(id: string): { year: number; round: number } | undefined {
  const m = /^jolpica-(\d{4})-(\d{1,2})$/.exec(id);
  return m ? { year: Number(m[1]), round: Number(m[2]) } : undefined;
}

export function teamColourOf(constructorId: string): string | undefined {
  return TEAM_COLOURS[constructorId];
}

export function tla(d: JolpicaDriver): string {
  return (d.code ?? d.familyName.replace(/[^A-Za-z]/g, '').slice(0, 3)).toUpperCase();
}

const fmtGap = (ms: number) => `+${(ms / 1000).toFixed(3)}`;

/**
 * Builds a race timeline from lap times: each car's line crossings are the running sum of its lap
 * times from the scheduled start, which also yields exact gaps and intervals at every crossing.
 */
export function lapModeEvents(
  race: JolpicaRace,
  laps: { number: number; Timings: { driverId: string; position: string; time: string }[] }[],
  pitStops: NonNullable<JolpicaRace['PitStops']>,
): { meta: SessionMeta; events: FeedEvent[] } {
  const year = Number(race.season);
  const round = Number(race.round);
  const t0 = raceStart(race);
  const results = race.Results ?? [];
  const numOf = new Map(results.map((r) => [r.Driver.driverId, r.number]));
  const meta: SessionMeta = {
    id: jolpicaSessionId(year, round),
    year,
    round,
    meetingName: race.raceName,
    sessionName: 'Race',
    sessionType: 'Race',
    kind: 'race',
    circuitName: race.Circuit.circuitName,
    country: race.Circuit.Location.country,
    location: race.Circuit.Location.locality,
    start: new Date(t0).toISOString(),
    gmtOffset: '00:00:00',
  };

  const events: FeedEvent[] = [];
  const at = (t: number, topic: FeedEvent['topic'], data: unknown, full = false) =>
    events.push(full ? { t, topic, data, full } : { t, topic, data });

  const pre = t0 - 120_000;
  at(
    pre,
    'SessionInfo',
    {
      Meeting: {
        Name: race.raceName,
        Location: race.Circuit.Location.locality,
        Country: { Name: race.Circuit.Location.country },
        Circuit: { ShortName: race.Circuit.circuitName },
      },
      Type: 'Race',
      Name: 'Race',
      StartDate: new Date(t0).toISOString().slice(0, 19),
      GmtOffset: '00:00:00',
      ArchiveStatus: { Status: 'Complete' },
    },
    true,
  );
  at(pre, 'SessionStatus', { Status: 'Inactive' }, true);
  at(pre, 'TrackStatus', { Status: '1', Message: 'AllClear' }, true);
  const drivers: Record<string, unknown> = {};
  const lines: Record<string, unknown> = {};
  const app: Record<string, unknown> = {};
  results.forEach((r, i) => {
    const colour = teamColourOf(r.Constructor.constructorId);
    drivers[r.number] = {
      RacingNumber: r.number,
      Tla: tla(r.Driver),
      FullName: `${r.Driver.givenName} ${r.Driver.familyName}`,
      BroadcastName: `${r.Driver.givenName[0]} ${r.Driver.familyName.toUpperCase()}`,
      TeamName: r.Constructor.name,
      ...(colour ? { TeamColour: colour } : {}),
      Line: i + 1,
    };
    const grid = Number(r.grid);
    lines[r.number] = {
      RacingNumber: r.number,
      Line: grid || i + 1,
      Position: String(grid || i + 1),
      NumberOfLaps: 0,
      NumberOfPitStops: 0,
    };
    app[r.number] = { RacingNumber: r.number, GridPos: grid ? String(grid) : '' };
  });
  at(pre, 'DriverList', drivers, true);
  at(pre, 'TimingData', { Lines: lines }, true);
  at(pre, 'TimingAppData', { Lines: app }, true);
  const totalLaps = Number(results[0]?.laps ?? laps.length) || laps.length;
  at(pre, 'LapCount', { CurrentLap: 1, TotalLaps: totalLaps }, true);
  at(t0, 'SessionStatus', { Status: 'Started' });

  // Crossing times per driver and lap.
  const cross = new Map<string, number[]>();
  const pos = new Map<string, number[]>();
  for (const lap of laps) {
    for (const timing of lap.Timings) {
      const num = numOf.get(timing.driverId);
      const ms = parseLapTime(timing.time);
      if (!num || ms === undefined) continue;
      const list = cross.get(num) ?? [t0];
      if (list.length !== lap.number) continue; // a gap in the data: stop this car here
      list.push(list[list.length - 1]! + ms);
      cross.set(num, list);
      (pos.get(num) ?? pos.set(num, []).get(num)!)[lap.number] = Number(timing.position);
    }
  }

  const leaderOf = (lap: number) => {
    for (const [num, p] of pos) if (p[lap] === 1) return num;
    return undefined;
  };
  const aheadOf = (lap: number, position: number) => {
    for (const [num, p] of pos) if (p[lap] === position - 1) return num;
    return undefined;
  };

  let overallBest = Infinity;
  const personalBest = new Map<string, number>();
  const crossings: { t: number; num: string; lap: number }[] = [];
  for (const [num, list] of cross)
    for (let lap = 1; lap < list.length; lap++) crossings.push({ t: list[lap]!, num, lap });
  crossings.sort((a, b) => a.t - b.t);

  let leaderLap = 0;
  for (const { t, num, lap } of crossings) {
    const list = cross.get(num)!;
    const ms = list[lap]! - list[lap - 1]!;
    const pb = ms < (personalBest.get(num) ?? Infinity);
    const ob = ms < overallBest;
    if (pb) personalBest.set(num, ms);
    if (ob) overallBest = ms;
    const position = pos.get(num)?.[lap] ?? 0;
    const leader = leaderOf(lap);
    const leaderCross = leader ? cross.get(leader)?.[lap] : undefined;
    const ahead = aheadOf(lap, position);
    const aheadCross = ahead ? cross.get(ahead)?.[lap] : undefined;
    const lapsDown = leader ? (cross.get(leader) ?? []).filter((x, i) => i > lap && x < t).length : 0;
    const line: Record<string, unknown> = {
      NumberOfLaps: lap,
      Position: String(position),
      Line: position,
      LastLapTime: { Value: formatLapTime(ms), PersonalFastest: pb, OverallFastest: ob },
      GapToLeader:
        position === 1
          ? `LAP ${lap + 1}`
          : lapsDown > 0
            ? `${lapsDown}L`
            : leaderCross
              ? fmtGap(t - leaderCross)
              : '',
      IntervalToPositionAhead: {
        Value: position === 1 ? `LAP ${lap + 1}` : aheadCross !== undefined ? fmtGap(t - aheadCross) : '',
      },
    };
    if (pb) line.BestLapTime = { Value: formatLapTime(ms), Lap: lap };
    at(t, 'TimingData', { Lines: { [num]: line } });
    if (position === 1 && lap > leaderLap) {
      leaderLap = lap;
      if (lap < totalLaps) at(t, 'LapCount', { CurrentLap: lap + 1 });
    }
  }

  // Pit stops: entry shortly before the in-lap crossing, exit after the lane time.
  const stopsByDriver = new Map<string, number>();
  for (const stop of pitStops) {
    const num = numOf.get(stop.driverId);
    const inLapEnd = num ? cross.get(num)?.[Number(stop.lap)] : undefined;
    const lane = parseLapTime(stop.duration);
    if (!num || inLapEnd === undefined || lane === undefined || lane > 600_000) continue;
    const n = (stopsByDriver.get(num) ?? 0) + 1;
    stopsByDriver.set(num, n);
    const entry = inLapEnd - 5_000;
    at(entry, 'TimingData', { Lines: { [num]: { InPit: true, NumberOfPitStops: n } } });
    at(entry + lane, 'TimingData', { Lines: { [num]: { InPit: false, PitOut: true } } });
    at(entry + lane, 'PitLaneTimeCollection', {
      PitTimes: { [num]: { RacingNumber: num, Duration: (lane / 1000).toFixed(1), Lap: stop.lap } },
    });
    const next = cross.get(num)?.[Number(stop.lap) + 1];
    if (next !== undefined) at(next, 'TimingData', { Lines: { [num]: { PitOut: false } } });
  }

  // Retirements.
  for (const r of results) {
    // Lapped cars finished too ("+1 Lap" in older seasons, "Lapped" since 2025).
    if (r.status === 'Finished' || r.status === 'Lapped' || /^\+\d+ Laps?$/.test(r.status)) continue;
    const list = cross.get(r.number);
    const last = list?.[list.length - 1] ?? t0;
    // Retired cars drop to the bottom of the order, like in the live feed.
    at(last + 60_000, 'TimingData', {
      Lines: { [r.number]: { Retired: true, ShowPosition: false, Line: 90 + Number(r.position) } },
    });
  }

  const finish = Math.max(...crossings.map((c) => c.t), t0);
  at(finish, 'RaceControlMessages', {
    Messages: {
      '0': {
        Utc: new Date(finish).toISOString().slice(0, 19),
        Lap: totalLaps,
        Category: 'Flag',
        Flag: 'CHEQUERED',
        Scope: 'Track',
        Message: 'CHEQUERED FLAG',
      },
    },
  });
  at(finish, 'SessionStatus', { Status: 'Finished' });
  at(finish + 600_000, 'SessionStatus', { Status: 'Finalised' });

  events.sort((a, b) => a.t - b.t);
  return { meta, events };
}
