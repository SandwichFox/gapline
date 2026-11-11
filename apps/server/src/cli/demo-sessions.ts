// Synthetic practice and qualifying sessions of the demo weekend, in the live feed's format, so the
// long-run and qualifying panels can be tried and tested without network access. Nothing in them
// is real data.

import { formatLapTime, type FeedEvent, type SessionMeta } from '@gapline/core';
import { DEMO_CIRCUIT_KEY, DEMO_MEETING_KEY, DRIVERS, rng } from './demo-data';

export const DEMO_PRACTICE_ID = 'demo-practice';
export const DEMO_QUALI_ID = 'demo-quali';

type LapKind = 'out' | 'push' | 'cool' | 'run' | 'in';
interface Lap {
  kind: LapKind;
  ms: number;
}
export interface Run {
  at: number;
  compound: string;
  laps: Lap[];
}

const SPLIT = [0.31, 0.36, 0.33];

/** Builds a timed session from each driver's runs. Qualifying parts eliminate the slowest cars. */
function timedSession(opts: {
  meta: SessionMeta;
  type: string;
  start: number;
  /** Session parts (one for practice); runs belong to the part they start in. */
  parts: { start: number; end: number }[];
  /** Cars in each qualifying part, e.g. [10, 7, 4]. */
  noEntries?: number[];
  runs: Record<string, Run[]>;
}): { meta: SessionMeta; events: FeedEvent[] } {
  const { meta, type, start, parts, noEntries, runs } = opts;
  const quali = Boolean(noEntries);
  const events: FeedEvent[] = [];
  const at = (t: number, topic: FeedEvent['topic'], data: unknown, full = false) =>
    events.push(full ? { t, topic, data, full } : { t, topic, data });
  const lines = (patch: Record<string, unknown>) => ({ Lines: patch });
  const pre = start - 120_000;
  const end = parts[parts.length - 1]!.end;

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
      ArchiveStatus: { Status: 'Generating' },
      Type: type,
      Name: meta.sessionName,
      StartDate: new Date(start + 3600_000).toISOString().slice(0, 19),
      GmtOffset: '01:00:00',
    },
    true,
  );
  const driverList: Record<string, unknown> = {};
  const timing: Record<string, unknown> = {};
  const app: Record<string, unknown> = {};
  const stats: Record<string, unknown> = {};
  DRIVERS.forEach((d, i) => {
    driverList[d.num] = {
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
      ShowPosition: false,
      InPit: true,
      NumberOfLaps: 0,
      Sectors: [{ Value: '' }, { Value: '' }, { Value: '' }],
      ...(quali ? { BestLapTimes: [{ Value: '' }, { Value: '' }, { Value: '' }], KnockedOut: false } : {}),
    };
    app[d.num] = { RacingNumber: d.num, Stints: [] };
    stats[d.num] = {
      RacingNumber: d.num,
      BestSectors: [{ Value: '' }, { Value: '' }, { Value: '' }],
    };
  });
  at(pre, 'DriverList', driverList, true);
  at(pre, 'TimingData', { ...(quali ? { SessionPart: 1, NoEntries: noEntries } : {}), Lines: timing }, true);
  at(pre, 'TimingAppData', { Lines: app }, true);
  at(pre, 'TimingStats', { Lines: stats }, true);
  at(pre, 'TrackStatus', { Status: '1', Message: 'AllClear' }, true);
  at(pre, 'SessionStatus', { Status: 'Inactive' }, true);
  at(pre, 'RaceControlMessages', { Messages: [] }, true);
  at(
    pre,
    'ExtrapolatedClock',
    { Utc: new Date(pre).toISOString(), Remaining: '01:00:00', Extrapolating: false },
    true,
  );

  parts.forEach((p, i) => {
    if (i > 0) at(p.start - 1000, 'TimingData', { SessionPart: i + 1 });
    at(p.start, 'SessionStatus', { Status: 'Started' });
    const mins = Math.round((p.end - p.start) / 60_000);
    at(p.start, 'ExtrapolatedClock', {
      Utc: new Date(p.start).toISOString(),
      Remaining: `00:${String(mins).padStart(2, '0')}:00`,
      Extrapolating: true,
    });
    at(p.end, 'SessionStatus', { Status: 'Finished' });
    if (i < parts.length - 1) at(p.end + 60_000, 'SessionStatus', { Status: 'Inactive' });
  });
  at(end + 300_000, 'SessionStatus', { Status: 'Finalised' });
  at(end + 300_000, 'SessionInfo', { ArchiveStatus: { Status: 'Complete' } });

  // Lap timeline per driver: crossing times and what happened on each lap.
  type Crossing = { num: string; t: number; lap: Lap; startT: number; stint: number; compound: string };
  const crossings: Crossing[] = [];
  for (const d of DRIVERS) {
    (runs[d.num] ?? []).forEach((run, stint) => {
      let t = run.at;
      at(run.at, 'TimingData', lines({ [d.num]: { InPit: false, PitOut: true } }));
      at(
        run.at,
        'TimingAppData',
        lines({
          [d.num]: {
            Stints: { [stint]: { Compound: run.compound, New: 'true', StartLaps: 0, TotalLaps: 0 } },
          },
        }),
      );
      at(run.at + 5000, 'TimingData', lines({ [d.num]: { PitOut: false } }));
      for (const lap of run.laps) {
        crossings.push({ num: d.num, t: t + lap.ms, lap, startT: t, stint, compound: run.compound });
        t += lap.ms;
      }
    });
  }
  crossings.sort((a, b) => a.t - b.t);

  const laps: Record<string, number> = {};
  const stintLaps: Record<string, number> = {};
  const best: Record<string, number> = {};
  const partBest: Record<string, number>[] = parts.map(() => ({}));
  const bestSectors: Record<string, number[]> = {};
  const knockedOut = new Set<string>();
  const knockedOutOrder: string[] = [];
  let overall = Infinity;
  const partOf = (t: number) =>
    Math.max(
      0,
      parts.findIndex((p) => t >= p.start - 600_000 && t <= p.end + 300_000),
    );
  const knockouts: { t: number; part: number }[] = quali
    ? parts.slice(0, -1).map((p, i) => ({ t: p.end + 240_000, part: i }))
    : [];

  const positions = (part: number) => {
    const times = quali ? partBest[part]! : best;
    const order = [...DRIVERS]
      .filter((d) => !knockedOut.has(d.num))
      .sort((a, b) => (times[a.num] ?? Infinity) - (times[b.num] ?? Infinity));
    const patch: Record<string, unknown> = {};
    order.forEach((d, i) => {
      patch[d.num] = { Position: String(i + 1), Line: i + 1, ShowPosition: times[d.num] !== undefined };
    });
    // Knocked-out cars keep the places below.
    knockedOutOrder.forEach((num, i) => {
      patch[num] = { Line: order.length + i + 1 };
    });
    return patch;
  };

  for (const c of crossings) {
    while (knockouts.length && knockouts[0]!.t <= c.t) {
      const ko = knockouts.shift()!;
      const advance = noEntries![ko.part + 1]!;
      const order = [...DRIVERS]
        .filter((d) => !knockedOut.has(d.num))
        .sort((a, b) => (partBest[ko.part]![a.num] ?? Infinity) - (partBest[ko.part]![b.num] ?? Infinity));
      const out = order.slice(advance);
      for (const d of out) knockedOut.add(d.num);
      knockedOutOrder.unshift(...out.map((d) => d.num));
      at(ko.t, 'TimingData', lines(Object.fromEntries(out.map((d) => [d.num, { KnockedOut: true }]))));
    }

    const { num, lap, startT } = c;
    const part = partOf(c.t);
    const split = SPLIT.map((f) => Math.round(lap.ms * f));
    split[2] = lap.ms - split[0]! - split[1]!;
    const timed = lap.kind !== 'in';
    const ps = (bestSectors[num] ??= [Infinity, Infinity, Infinity]);
    const sectorPatch = (i: number) => {
      const v = split[i]!;
      const personal = timed && v < ps[i]!;
      if (personal) {
        ps[i] = v;
        at(startT + split.slice(0, i + 1).reduce((a, b) => a + b, 0), 'TimingStats', {
          Lines: { [num]: { BestSectors: { [i]: { Value: (v / 1000).toFixed(3) } } } },
        });
      }
      return { Value: (v / 1000).toFixed(3), PersonalFastest: personal };
    };
    at(
      startT + split[0]!,
      'TimingData',
      lines({ [num]: { Sectors: { '0': sectorPatch(0), '1': { Value: '' }, '2': { Value: '' } } } }),
    );
    at(startT + split[0]! + split[1]!, 'TimingData', lines({ [num]: { Sectors: { '1': sectorPatch(1) } } }));

    laps[num] = (laps[num] ?? 0) + 1;
    stintLaps[`${num}:${c.stint}`] = (stintLaps[`${num}:${c.stint}`] ?? 0) + 1;
    const patch: Record<string, unknown> = {
      NumberOfLaps: laps[num],
      Sectors: { '2': sectorPatch(2) },
    };
    if (lap.kind === 'in') patch.InPit = true;
    else {
      const personal = lap.ms < (best[num] ?? Infinity);
      const fastest = lap.ms < overall;
      patch.LastLapTime = {
        Value: formatLapTime(lap.ms),
        PersonalFastest: personal,
        OverallFastest: fastest,
      };
      if (personal) {
        best[num] = lap.ms;
        patch.BestLapTime = { Value: formatLapTime(lap.ms), Lap: laps[num] };
      }
      if (fastest) overall = lap.ms;
      if (
        quali &&
        (lap.kind === 'push' || lap.kind === 'cool') &&
        lap.ms < (partBest[part]![num] ?? Infinity)
      ) {
        partBest[part]![num] = lap.ms;
        patch.BestLapTimes = { [part]: { Value: formatLapTime(lap.ms), Lap: laps[num] } };
      }
    }
    // A car on its in-lap enters the pit lane just before the line.
    if (lap.kind === 'in') at(c.t - 4000, 'TimingData', lines({ [num]: { InPit: true } }));
    // The crossing car's lap and everyone's new positions in one update.
    const update = positions(part);
    update[num] = { ...(update[num] as object), ...patch };
    at(c.t, 'TimingData', lines(update));
    at(
      c.t,
      'TimingAppData',
      lines({ [num]: { Stints: { [c.stint]: { TotalLaps: stintLaps[`${num}:${c.stint}`] } } } }),
    );
  }
  for (const ko of knockouts) {
    const advance = noEntries![ko.part + 1]!;
    const order = [...DRIVERS]
      .filter((d) => !knockedOut.has(d.num))
      .sort((a, b) => (partBest[ko.part]![a.num] ?? Infinity) - (partBest[ko.part]![b.num] ?? Infinity));
    const out = order.slice(advance);
    for (const d of out) knockedOut.add(d.num);
    knockedOutOrder.unshift(...out.map((d) => d.num));
    at(ko.t, 'TimingData', lines(Object.fromEntries(out.map((d) => [d.num, { KnockedOut: true }]))));
  }
  for (let t = pre; t < end + 300_000; t += 60_000) {
    at(t, 'WeatherData', {
      AirTemp: '23.5',
      TrackTemp: '36.0',
      Humidity: '50.0',
      Pressure: '1012.0',
      Rainfall: '0',
      WindDirection: '210',
      WindSpeed: '1.8',
    });
  }
  events.sort((a, b) => a.t - b.t);
  return { meta, events };
}

const meta = (id: string, sessionName: string, kind: SessionMeta['kind'], start: number): SessionMeta => ({
  id,
  year: 2026,
  meetingKey: DEMO_MEETING_KEY,
  meetingName: 'Demo Grand Prix (synthetic)',
  sessionName,
  sessionType: kind === 'practice' ? 'Practice' : 'Qualifying',
  kind,
  circuitKey: DEMO_CIRCUIT_KEY,
  circuitName: 'Demo Circuit',
  country: 'Demoland',
  location: 'Testville',
  start: new Date(start).toISOString(),
  gmtOffset: '01:00:00',
});

const PRACTICE_START = Date.UTC(2026, 0, 2, 13, 0, 0);

/** One hour of practice: a qualifying run for everyone, and long runs on three compounds. */
export function generatePractice(start = PRACTICE_START) {
  return timedSession({
    meta: meta(DEMO_PRACTICE_ID, 'Practice 2', 'practice', start),
    type: 'Practice',
    start,
    parts: [{ start, end: start + 3_600_000 }],
    runs: practiceRuns(start),
  });
}

/** Each driver's runs in practice. */
export function practiceRuns(start = PRACTICE_START): Record<string, Run[]> {
  const rand = rng(7);
  const compounds = ['MEDIUM', 'HARD', 'SOFT'];
  // Tyre degradation per lap by compound (ms).
  const deg: Record<string, number> = { SOFT: 140, MEDIUM: 90, HARD: 50 };
  const runs: Record<string, Run[]> = {};
  DRIVERS.forEach((d, i) => {
    const push = 88_500 + d.pace;
    const list: Run[] = [
      {
        at: start + 120_000 + i * 25_000,
        compound: 'SOFT',
        laps: [
          { kind: 'out', ms: 115_000 },
          { kind: 'push', ms: push },
          { kind: 'cool', ms: 118_000 },
          { kind: 'push', ms: push - 150 },
          { kind: 'in', ms: 112_000 },
        ],
      },
    ];
    if (i < 6) {
      const compound = compounds[i % 3]!;
      const laps: Lap[] = [{ kind: 'out', ms: 112_000 }];
      for (let k = 1; k <= 9; k++) {
        // One run has a lap in traffic.
        const traffic = i === 1 && k === 4 ? 2_600 : 0;
        laps.push({
          kind: 'run',
          ms: Math.round(92_000 + d.pace + deg[compound]! * k + (rand() - 0.5) * 300 + traffic),
        });
      }
      laps.push({ kind: 'in', ms: 112_000 });
      list.push({ at: start + 1_500_000 + i * 40_000, compound, laps });
    }
    runs[d.num] = list;
  });
  return runs;
}

const QUALI_START = Date.UTC(2026, 0, 3, 14, 0, 0);
/** Q1–Q3, twelve minutes each with five between: room for two runs (out, push, in) per car. */
export const Q_PARTS = [0, 1, 2].map((i) => ({
  start: QUALI_START + i * 17 * 60_000,
  end: QUALI_START + (i * 17 + 12) * 60_000,
}));
/** VAL's last Q1 lap, which lifts VAL into Q2 at OKA's expense. */
export const VAL_LAST_LAP = { start: Q_PARTS[0]!.start + 600_000, ms: 87_400 };
/** A moment on that lap after the second sector, when the projection already sees the swap. */
export const DEMO_QUALI_FOCUS = VAL_LAST_LAP.start + Math.round(VAL_LAST_LAP.ms * 0.67) + 3_000;

/** Cars in Q1–Q3: ten, seven go through to Q2, four to Q3. */
const Q_ENTRIES = [10, 7, 4];

/** Q1–Q3 with ten cars: seven go through to Q2, four to Q3. */
export function generateQualifying() {
  return timedSession({
    meta: meta(DEMO_QUALI_ID, 'Qualifying', 'qualifying', QUALI_START),
    type: 'Qualifying',
    start: QUALI_START,
    parts: Q_PARTS,
    noEntries: Q_ENTRIES,
    runs: qualifyingRuns(),
  });
}

/** Each driver's runs in qualifying, part by part: two each, the slowest dropping out after Q1 and Q2. */
export function qualifyingRuns(): Record<string, Run[]> {
  const noEntries = Q_ENTRIES;
  const runs: Record<string, Run[]> = {};
  const outMs = 105_000;
  for (const d of DRIVERS) runs[d.num] = [];
  let active = [...DRIVERS];
  Q_PARTS.forEach((p, part) => {
    const bestInPart = new Map<string, number>();
    active.forEach((d, i) => {
      const push = 88_000 + d.pace - part * 200;
      // The first run early in the part, the second late, with a while in the garage between.
      runs[d.num]!.push({
        at: p.start + 20_000 + i * 12_000,
        compound: 'SOFT',
        laps: [
          { kind: 'out', ms: outMs },
          { kind: 'push', ms: push },
          { kind: 'in', ms: 110_000 },
        ],
      });
      const special = part === 0 && d.tla === 'VAL';
      const last = special ? VAL_LAST_LAP.ms : push - 300;
      runs[d.num]!.push({
        at: special ? VAL_LAST_LAP.start - outMs : p.end - 330_000 + i * 12_000,
        compound: 'SOFT',
        laps: [
          { kind: 'out', ms: outMs },
          { kind: 'push', ms: last },
          { kind: 'in', ms: 110_000 },
        ],
      });
      bestInPart.set(d.num, Math.min(push, last));
    });
    // Only the cars that go through run in the next part.
    if (part + 1 < noEntries.length)
      active = [...active]
        .sort((a, b) => bestInPart.get(a.num)! - bestInPart.get(b.num)!)
        .slice(0, noEntries[part + 1]);
  });
  return runs;
}
