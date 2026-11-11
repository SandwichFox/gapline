// Generates a synthetic, clearly fictional race ("Demo Grand Prix") in the live feed's format, for
// demos without network access and for end-to-end tests. Nothing in it is real data.
//   pnpm --filter @gapline/server demo [dataDir]

import {
  formatLapTime,
  type CarSample,
  type FeedEvent,
  type PosSample,
  type SessionMeta,
} from '@gapline/core';
import path from 'node:path';
import { TranscriptStore } from '../radio/transcripts';
import { SessionStore, writeEvents } from '../timeline/store';
import { DEMO_CIRCUIT_KEY, DEMO_MEETING_KEY, DRIVERS, demoTrackPoint, rng } from './demo-data';
import { generatePractice, generateQualifying } from './demo-sessions';

export const DEMO_ID = 'demo-race';
/** Where the race's team radio would be on F1's static host. */
export const DEMO_PATH = '2026/2026-01-04_Demo_Grand_Prix/2026-01-04_Race/';

/** Team radio with ready transcripts (there is no audio): lap, driver, words. */
export const DEMO_RADIO = [
  {
    lap: 3,
    num: '4',
    file: 'RIV_4_20260104_140500',
    en: 'Gap to Dubois is 1.2 seconds. Keep pushing.',
    de: 'Der Abstand zu Dubois beträgt 1,2 Sekunden. Weiter pushen.',
  },
  {
    lap: 8,
    num: '7',
    file: 'DUB_7_20260104_141200',
    en: 'Safety car, safety car. Box this lap, box.',
    de: 'Safety Car, Safety Car. Komm in dieser Runde an die Box.',
  },
  {
    lap: 12,
    num: '16',
    file: 'HAL_16_20260104_141800',
    en: 'The tyres are gone, I have no grip at all.',
    de: 'Die Reifen sind hinüber, ich habe überhaupt keinen Grip.',
  },
  {
    lap: 18,
    num: '11',
    file: 'KOV_11_20260104_142700',
    en: 'Copy. Two laps to go, bring it home.',
    de: 'Verstanden. Noch zwei Runden, bring es nach Hause.',
  },
];

const LAPS = 20;
const BASE = 90_000;
const SC_LAPS = [8, 9];
/** Lap each driver pits on (in-lap); some stop under the safety car. */
const PIT_LAP: Record<string, number> = {
  '4': 12,
  '11': 9,
  '7': 11,
  '21': 9,
  '16': 13,
  '33': 10,
  '9': 9,
  '28': 12,
  '50': 11,
  '62': 13,
};

export function generateDemo(start = Date.UTC(2026, 0, 4, 14, 0, 0)): {
  meta: SessionMeta;
  events: FeedEvent[];
} {
  const rand = rng(42);
  const meta: SessionMeta = {
    id: DEMO_ID,
    year: 2026,
    meetingKey: DEMO_MEETING_KEY,
    meetingName: 'Demo Grand Prix (synthetic)',
    sessionName: 'Race',
    sessionType: 'Race',
    kind: 'race',
    circuitKey: DEMO_CIRCUIT_KEY,
    circuitName: 'Demo Circuit',
    country: 'Demoland',
    location: 'Testville',
    start: new Date(start).toISOString(),
    gmtOffset: '01:00:00',
  };

  // Line crossings per driver; index = lap (0 = start).
  const cross: Record<string, number[]> = {};
  const age: Record<string, number> = {};
  DRIVERS.forEach((d, i) => {
    cross[d.num] = [start + i * 250];
    age[d.num] = 0;
  });
  for (let lap = 1; lap <= LAPS; lap++) {
    const order = [...DRIVERS].sort((a, b) => cross[a.num]![lap - 1]! - cross[b.num]![lap - 1]!);
    const leaderPrev = cross[order[0]!.num]![lap - 1]!;
    order.forEach((d, rank) => {
      const prev = cross[d.num]![lap - 1]!;
      let t: number;
      if (SC_LAPS.includes(lap)) {
        // Safety car: the field closes up behind the leader.
        const leaderT = leaderPrev + 118_000;
        t = Math.max(prev + 100_000, leaderT + rank * (lap === SC_LAPS[1] ? 900 : 2500));
      } else {
        const tyre = age[d.num]! * 60 - (age[d.num]! < 3 ? 600 : 0);
        t = prev + BASE + d.pace + tyre - lap * 40 + (rand() - 0.5) * 600 + (lap === 1 ? 6000 : 0);
      }
      if (PIT_LAP[d.num] === lap) t += 3_000;
      if (PIT_LAP[d.num] === lap - 1) t += SC_LAPS.includes(lap - 1) ? 9_000 : 18_000;
      cross[d.num]![lap] = Math.round(t);
      age[d.num] = PIT_LAP[d.num] === lap ? 0 : age[d.num]! + 1;
    });
  }

  const events: FeedEvent[] = [];
  const at = (t: number, topic: FeedEvent['topic'], data: unknown, full = false) =>
    events.push(full ? { t, topic, data, full } : { t, topic, data });
  const line = (num: string, patch: Record<string, unknown>) => ({ Lines: { [num]: patch } });
  const gap = (ms: number) => `+${(ms / 1000).toFixed(3)}`;
  let rc = 0;
  const message = (t: number, lap: number, m: Record<string, unknown>) =>
    at(t, 'RaceControlMessages', {
      Messages: { [rc++]: { Utc: new Date(t).toISOString().slice(0, 19), Lap: lap, ...m } },
    });

  const pre = start - 120_000;
  at(
    pre,
    'SessionInfo',
    {
      Meeting: {
        Key: DEMO_MEETING_KEY,
        Name: meta.meetingName,
        Location: 'Testville',
        Country: { Code: 'DEM', Name: 'Demoland' },
        Circuit: { Key: DEMO_CIRCUIT_KEY, ShortName: 'Demo Circuit' },
      },
      // As F1's feed: the archive is generated while the session runs, complete once it is over.
      ArchiveStatus: { Status: 'Generating' },
      Type: 'Race',
      Name: 'Race',
      StartDate: new Date(start + 3600_000).toISOString().slice(0, 19),
      GmtOffset: '01:00:00',
      Path: DEMO_PATH,
    },
    true,
  );
  const drivers: Record<string, unknown> = {};
  const timing: Record<string, unknown> = {};
  const app: Record<string, unknown> = {};
  DRIVERS.forEach((d, i) => {
    drivers[d.num] = {
      RacingNumber: d.num,
      Tla: d.tla,
      FullName: `${d.first} ${d.last.toUpperCase()}`,
      BroadcastName: `${d.first[0]} ${d.last.toUpperCase()}`,
      TeamName: d.team,
      TeamColour: d.colour,
      CountryCode: d.country,
      Line: i + 1,
    };
    timing[d.num] = {
      RacingNumber: d.num,
      Line: i + 1,
      Position: String(i + 1),
      ShowPosition: true,
      NumberOfLaps: 0,
      NumberOfPitStops: 0,
      Sectors: [{ Value: '' }, { Value: '' }, { Value: '' }],
    };
    app[d.num] = {
      RacingNumber: d.num,
      GridPos: String(i + 1),
      Stints: [{ Compound: 'MEDIUM', New: 'true', StartLaps: 0, TotalLaps: 0 }],
    };
  });
  at(pre, 'DriverList', drivers, true);
  at(pre, 'TimingData', { Lines: timing }, true);
  at(pre, 'TimingAppData', { Lines: app }, true);
  at(pre, 'TrackStatus', { Status: '1', Message: 'AllClear' }, true);
  at(pre, 'SessionStatus', { Status: 'Inactive' }, true);
  at(pre, 'LapCount', { CurrentLap: 1, TotalLaps: LAPS }, true);
  at(pre, 'RaceControlMessages', { Messages: [] }, true);
  at(pre, 'TeamRadio', { Captures: [] }, true);
  DEMO_RADIO.forEach((r, i) => {
    const t = start + r.lap * BASE + 30_000;
    at(t, 'TeamRadio', {
      Captures: {
        [i]: { Utc: new Date(t).toISOString(), RacingNumber: r.num, Path: `TeamRadio/${r.file}.mp3` },
      },
    });
  });
  at(
    pre,
    'ExtrapolatedClock',
    { Utc: new Date(pre).toISOString(), Remaining: '02:00:00', Extrapolating: false },
    true,
  );
  message(pre + 10_000, 1, {
    Category: 'Flag',
    Flag: 'GREEN',
    Scope: 'Track',
    Message: 'GREEN LIGHT - PIT EXIT OPEN',
  });
  at(start, 'SessionStatus', { Status: 'Started' });
  at(start, 'ExtrapolatedClock', {
    Utc: new Date(start).toISOString(),
    Remaining: '02:00:00',
    Extrapolating: true,
  });
  for (let t = pre; t < cross['4']![LAPS]! + 300_000; t += 60_000) {
    const k = (t - pre) / 60_000;
    at(t, 'WeatherData', {
      AirTemp: (24 + k * 0.02).toFixed(1),
      TrackTemp: (38 - k * 0.05).toFixed(1),
      Humidity: '48.0',
      Pressure: '1012.0',
      Rainfall: '0',
      WindDirection: String(200 + (k % 40)),
      WindSpeed: '2.1',
    });
  }

  // Timing, lap by lap in crossing order.
  let overall = Infinity;
  const sectorBest = [Infinity, Infinity, Infinity];
  const pb: Record<string, number> = {};
  const psb: Record<string, number[]> = {};
  const stops: Record<string, number> = {};
  const leaderLap = new Set<number>();
  // Running order, starting from the grid.
  const running = DRIVERS.map((d) => d.num);
  const crossings = DRIVERS.flatMap((d) => cross[d.num]!.slice(1).map((t, i) => ({ d, lap: i + 1, t }))).sort(
    (a, b) => a.t - b.t,
  );
  for (const { d, lap, t } of crossings) {
    const prev = cross[d.num]![lap - 1]!;
    const ms = t - prev;
    const split = [0.31, 0.36, 0.33].map((f) => Math.round(ms * f));
    split[2] = ms - split[0]! - split[1]!;
    const ps = (psb[d.num] ??= [Infinity, Infinity, Infinity]);
    const flags = split.map((v, i) => {
      const personal = v < ps[i]!;
      const best = v < sectorBest[i]!;
      if (personal) ps[i] = v;
      if (best) sectorBest[i] = v;
      return { PersonalFastest: personal, OverallFastest: best };
    });
    // Intermediate and finish line speeds, fixed per car and lap (no draw from rand).
    const trap = (base: number, k: number) => ({ Value: String(base + ((lap * k + Number(d.num)) % 19)) });
    const segs = (i: number) =>
      Array.from({ length: 7 }, () => ({
        Status: flags[i]!.OverallFastest ? 2051 : flags[i]!.PersonalFastest ? 2049 : 2048,
      }));
    at(
      prev + split[0]!,
      'TimingData',
      line(d.num, {
        Sectors: {
          '0': { Value: (split[0]! / 1000).toFixed(3), ...flags[0], Segments: segs(0) },
          '1': { Value: '' },
          '2': { Value: '' },
        },
        Speeds: { I1: trap(282, 7) },
      }),
    );
    at(
      prev + split[0]! + split[1]!,
      'TimingData',
      line(d.num, {
        Sectors: { '1': { Value: (split[1]! / 1000).toFixed(3), ...flags[1], Segments: segs(1) } },
        Speeds: { I2: trap(251, 3) },
      }),
    );

    const order = [...DRIVERS].sort(
      (a, b) => (cross[a.num]![lap] ?? Infinity) - (cross[b.num]![lap] ?? Infinity),
    );
    const position = order.findIndex((x) => x.num === d.num) + 1;
    const leaderT = cross[order[0]!.num]![lap]!;
    const aheadT = position > 1 ? cross[order[position - 2]!.num]![lap]! : t;
    const personal = ms < (pb[d.num] ?? Infinity);
    const best = ms < overall;
    if (personal) pb[d.num] = ms;
    if (best) overall = ms;
    // The car moves up past those it passed since its last crossing; like the real feed, renumber
    // them in the same message so no two cars share a position. They get the order and gaps they
    // will have at the line.
    const from = running.indexOf(d.num);
    running.splice(from, 1);
    const behind = running
      .splice(position - 1, from - position + 1)
      .sort((a, b) => cross[a]![lap]! - cross[b]![lap]!);
    running.splice(position - 1, 0, d.num, ...behind);
    const passed: Record<string, unknown> = {};
    behind.forEach((num, i) => {
      const lineT = cross[num]![lap]!;
      passed[num] = {
        Position: String(position + i + 1),
        Line: position + i + 1,
        GapToLeader: gap(lineT - leaderT),
        IntervalToPositionAhead: { Value: gap(lineT - cross[i ? behind[i - 1]! : d.num]![lap]!) },
      };
    });
    at(t, 'TimingData', {
      Lines: {
        ...passed,
        [d.num]: {
          NumberOfLaps: lap,
          Position: String(position),
          Line: position,
          Sectors: { '2': { Value: (split[2]! / 1000).toFixed(3), ...flags[2], Segments: segs(2) } },
          LastLapTime: { Value: formatLapTime(ms), PersonalFastest: personal, OverallFastest: best },
          ...(personal ? { BestLapTime: { Value: formatLapTime(ms), Lap: lap } } : {}),
          GapToLeader: position === 1 ? `LAP ${Math.min(lap + 1, LAPS)}` : gap(t - leaderT),
          IntervalToPositionAhead: {
            Value: position === 1 ? `LAP ${Math.min(lap + 1, LAPS)}` : gap(t - aheadT),
            Catching: false,
          },
          Speeds: { ST: { Value: String(300 + Math.round(rand() * 25)) }, FL: trap(291, 5) },
          ...(stops[d.num] && PIT_LAP[d.num] === lap - 1 ? { PitOut: false } : {}),
        },
      },
    });
    const stint = stops[d.num] ? 1 : 0;
    at(
      t,
      'TimingAppData',
      line(d.num, { Stints: { [stint]: { TotalLaps: stint ? lap - PIT_LAP[d.num]! : lap } } }),
    );
    if (position === 1 && !leaderLap.has(lap)) {
      leaderLap.add(lap);
      if (lap < LAPS) at(t, 'LapCount', { CurrentLap: lap + 1 });
    }
    if (PIT_LAP[d.num] === lap) {
      stops[d.num] = 1;
      const entry = t - 4_000;
      const exit = t + 17_000;
      at(entry, 'TimingData', line(d.num, { InPit: true, NumberOfPitStops: 1 }));
      at(exit, 'TimingData', line(d.num, { InPit: false, PitOut: true }));
      at(exit, 'PitLaneTimeCollection', {
        PitTimes: { [d.num]: { RacingNumber: d.num, Duration: '21.0', Lap: String(lap) } },
      });
      // Stationary time between 2.2 and 3.4 s, fixed per car (no draw from rand, so the rest of
      // the race stays as it was).
      const stopTime = (2.2 + ((Number(d.num) * 7) % 13) / 10).toFixed(1);
      at(exit, 'PitStopSeries', {
        PitTimes: {
          [d.num]: [
            {
              Timestamp: new Date(exit).toISOString(),
              PitStop: { RacingNumber: d.num, PitStopTime: stopTime, PitLaneTime: '21.0', Lap: String(lap) },
            },
          ],
        },
      });
      at(
        exit,
        'TimingAppData',
        line(d.num, { Stints: { '1': { Compound: 'HARD', New: 'true', StartLaps: 0, TotalLaps: 0 } } }),
      );
      at(exit + 30_000, 'PitLaneTimeCollection', { PitTimes: { _deleted: [d.num] } });
    }
  }

  // Race control and track status.
  const leader = (lap: number) => Math.min(...DRIVERS.map((d) => cross[d.num]![lap]!));

  // The championship if the race ended now, after each of the leader's laps, as F1 sends it in
  // races: the points before the race (RIV leading KOV) and those of the order at the line.
  const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const BEFORE: Record<string, number> = {
    '4': 248,
    '11': 236,
    '7': 199,
    '21': 171,
    '16': 140,
    '33': 122,
    '9': 101,
    '28': 77,
    '50': 52,
    '62': 30,
  };
  const ranked = (points: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(points)
        .sort((x, y) => y[1] - x[1])
        .map(([key], i) => [key, i + 1]),
    );
  const teamOf = Object.fromEntries(DRIVERS.map((d) => [d.num, d.team]));
  const teamPoints = (points: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [num, p] of Object.entries(points)) out[teamOf[num]!] = (out[teamOf[num]!] ?? 0) + p;
    return out;
  };
  for (let lap = 1; lap <= LAPS; lap++) {
    const order = [...DRIVERS].sort((a, b) => cross[a.num]![lap]! - cross[b.num]![lap]!);
    const now = Object.fromEntries(
      DRIVERS.map((d) => [d.num, BEFORE[d.num]! + (POINTS[order.indexOf(d)] ?? 0)]),
    );
    const [posBefore, posNow] = [ranked(BEFORE), ranked(now)];
    const [teamsBefore, teamsNow] = [teamPoints(BEFORE), teamPoints(now)];
    const [teamPosBefore, teamPosNow] = [ranked(teamsBefore), ranked(teamsNow)];
    at(leader(lap) + 1_000, 'ChampionshipPrediction', {
      Drivers: Object.fromEntries(
        DRIVERS.map((d) => [
          d.num,
          {
            RacingNumber: d.num,
            CurrentPosition: posBefore[d.num],
            PredictedPosition: posNow[d.num],
            CurrentPoints: BEFORE[d.num],
            PredictedPoints: now[d.num],
          },
        ]),
      ),
      Teams: Object.fromEntries(
        Object.keys(teamsBefore).map((team) => [
          team,
          {
            TeamName: team,
            CurrentPosition: teamPosBefore[team],
            PredictedPosition: teamPosNow[team],
            CurrentPoints: teamsBefore[team],
            PredictedPoints: teamsNow[team],
          },
        ]),
      ),
    });
  }
  message(leader(4) + 20_000, 5, {
    Category: 'Other',
    Message: `CAR 7 (DUB) TIME ${formatLapTime(BASE + 900)} DELETED - TRACK LIMITS AT TURN 4 LAP 4`,
  });
  const scStart = leader(7) + 25_000;
  message(scStart - 3_000, 8, {
    Category: 'Flag',
    Flag: 'DOUBLE YELLOW',
    Scope: 'Sector',
    Sector: 6,
    Message: 'DOUBLE YELLOW IN TRACK SECTOR 6',
  });
  at(scStart, 'TrackStatus', { Status: '4', Message: 'SCDeployed' });
  message(scStart, 8, {
    Category: 'SafetyCar',
    Status: 'DEPLOYED',
    Mode: 'SAFETY CAR',
    Message: 'SAFETY CAR DEPLOYED',
  });
  message(leader(8) + 40_000, 9, {
    Category: 'SafetyCar',
    Status: 'IN THIS LAP',
    Mode: 'SAFETY CAR',
    Message: 'SAFETY CAR IN THIS LAP',
  });
  message(leader(9) - 2_000, 10, {
    Category: 'Flag',
    Flag: 'CLEAR',
    Scope: 'Sector',
    Sector: 6,
    Message: 'CLEAR IN TRACK SECTOR 6',
  });
  at(leader(9), 'TrackStatus', { Status: '1', Message: 'AllClear' });
  message(leader(9), 10, { Category: 'Flag', Flag: 'GREEN', Scope: 'Track', Message: 'TRACK CLEAR' });
  message(leader(14) + 10_000, 15, {
    Category: 'Other',
    Message: 'TURN 3 INCIDENT INVOLVING CARS 9 (BRE) AND 28 (LUN) NOTED - CAUSING A COLLISION',
  });
  message(leader(16) + 30_000, 17, {
    Category: 'Other',
    Message: 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 9 (BRE) - CAUSING A COLLISION',
  });
  const finish = leader(LAPS);
  message(finish, LAPS, { Category: 'Flag', Flag: 'CHEQUERED', Scope: 'Track', Message: 'CHEQUERED FLAG' });
  at(finish, 'SessionStatus', { Status: 'Finished' });
  at(finish, 'ExtrapolatedClock', {
    Utc: new Date(finish).toISOString(),
    Remaining: '01:28:00',
    Extrapolating: false,
  });
  at(finish + 300_000, 'SessionStatus', { Status: 'Finalised' });
  at(finish + 300_000, 'SessionInfo', { ArchiveStatus: { Status: 'Complete' } });

  // Car telemetry at 2 Hz in 2-second batches.
  for (let w = start; w < finish; w += 2000) {
    const batch: Record<string, CarSample[]> = {};
    for (const d of DRIVERS) {
      const samples: CarSample[] = [];
      for (const t of [w + 500, w + 1500]) {
        const lapStart = cross[d.num]!.findLast((x) => x <= t) ?? start;
        const phase = ((t - lapStart) / BASE) % 1;
        const wave = 0.5 + 0.5 * Math.sin(phase * Math.PI * 12);
        const braking = wave < 0.12;
        samples.push([
          t,
          Math.round(9000 + wave * 3000),
          Math.round(110 + wave * 210),
          Math.max(2, Math.round(2 + wave * 6)),
          braking ? 0 : Math.round(40 + wave * 60),
          braking ? 100 : 0,
          wave > 0.85 && phase < 0.2 ? 12 : 0,
        ]);
      }
      batch[d.num] = samples;
    }
    at(w + 2000, 'TelemetryCar', batch);
  }

  // Car positions at 2 Hz in 2-second batches, along the demo track by each lap's progress.
  for (let w = start; w < finish; w += 2000) {
    const batch: Record<string, PosSample[]> = {};
    for (const d of DRIVERS) {
      const laps = cross[d.num]!;
      batch[d.num] = [250, 750, 1250, 1750].map((dt) => {
        const t = w + dt;
        const lap = laps.findLastIndex((x) => x <= t);
        const frac = lap < 0 || lap >= LAPS ? 0 : (t - laps[lap]!) / (laps[lap + 1]! - laps[lap]!);
        const p = demoTrackPoint(frac);
        return [t, p.x, p.y, 0];
      });
    }
    at(w + 2000, 'TelemetryPos', batch);
  }

  events.sort((a, b) => a.t - b.t);
  return { meta, events };
}

/** Writes the demo weekend: practice, qualifying and the race. Returns the race. */
export async function writeDemo(dataDir: string): Promise<SessionMeta> {
  const store = new SessionStore(dataDir);
  const race = generateDemo();
  for (const { meta, events } of [generatePractice(), generateQualifying(), race]) {
    await writeEvents(store.eventsFile(meta.id, 'recording'), events);
    await store.updateSource(meta.id, meta, 'recording', {
      complete: true,
      from: events[0]!.t,
      to: events[events.length - 1]!.t,
      updatedAt: Date.now(),
      events: events.length,
      telemetry: events.some((e) => e.topic === 'TelemetryCar'),
    });
  }
  const transcripts = new TranscriptStore(path.join(dataDir, 'cache', 'radio'));
  for (const r of DEMO_RADIO) {
    await transcripts.put(`${DEMO_PATH}TeamRadio/${r.file}.mp3`, {
      raw: r.en,
      en: r.en,
      de: r.de,
      model: 'demo',
      at: 0,
    });
  }
  return race.meta;
}

// Run as the demo command itself, not when bundled into the server (which builds the demo sessions
// in memory for the overlay manager's examples, see timeline/replays.ts).
if (/generate-demo\.[jt]s$/.test(process.argv[1] ?? '')) {
  const dataDir = process.argv[2] ?? 'data';
  const meta = await writeDemo(dataDir);
  console.log(
    `wrote synthetic session ${meta.id} to ${dataDir}; open /replays/${meta.id} or run with LIVE_SOURCE=simulate:${meta.id}`,
  );
}
