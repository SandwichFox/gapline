import { describe, expect, it } from 'vitest';
import {
  selectDriverRows,
  selectRaceControl,
  selectRemaining,
  selectSessionEnd,
  selectStints,
  startingGrid,
} from './selectors';
import { applyEvents, createState, type LapRecord } from './state';
import type { FeedEvent } from './types';

const t = Date.UTC(2026, 9, 25, 20, 0, 0);

const events: FeedEvent[] = [
  {
    t,
    topic: 'DriverList',
    full: true,
    data: {
      '1': { Tla: 'NOR', FullName: 'Lando NORRIS', TeamName: 'McLaren', TeamColour: 'F47600', Line: 2 },
      '63': { Tla: 'RUS', FullName: 'George RUSSELL', TeamName: 'Mercedes', TeamColour: '00D7B6', Line: 1 },
    },
  },
  {
    t,
    topic: 'TimingData',
    full: true,
    data: {
      Lines: {
        '1': {
          Line: 2,
          Position: '2',
          Sectors: [
            { Value: '26.1', OverallFastest: true, Segments: [{ Status: 2051 }, { Status: 2049 }] },
            { Value: '39.0', PersonalFastest: true },
            { Value: '' },
          ],
          LastLapTime: { Value: '1:39.0', PersonalFastest: true },
        },
        '63': {
          Line: 1,
          Position: '1',
          InPit: true,
          Sectors: [{ Value: '26.3', Segments: [{ Status: 2064 }] }],
        },
      },
    },
  },
  {
    t,
    topic: 'TimingAppData',
    full: true,
    data: {
      Lines: {
        '1': {
          GridPos: '4',
          Stints: [
            { Compound: 'MEDIUM', New: 'true', TotalLaps: 20, StartLaps: 0 },
            { Compound: 'HARD', New: 'false', TotalLaps: 12, StartLaps: 3 },
          ],
        },
      },
    },
  },
  {
    t,
    topic: 'RaceControlMessages',
    full: true,
    data: { Messages: [{ Utc: '2026-10-25T19:59:00', Message: 'GREEN LIGHT' }, { Message: 'DRS ENABLED' }] },
  },
  {
    t,
    topic: 'ExtrapolatedClock',
    full: true,
    data: { Utc: '2026-10-25T20:00:00Z', Remaining: '01:00:00', Extrapolating: true },
  },
];

describe('selectors', () => {
  const s = applyEvents(createState(), events);

  it('builds driver rows in line order with colours', () => {
    const rows = selectDriverRows(s);
    expect(rows.map((r) => r.tla)).toEqual(['RUS', 'NOR']);
    const nor = rows[1]!;
    expect(nor.color).toBe('#F47600');
    expect(nor.sectors.map((x) => x.color)).toEqual(['purple', 'green', 'none']);
    expect(nor.sectors[0]!.segments).toEqual(['purple', 'green']);
    expect(nor.lastLap.color).toBe('green');
    expect(nor.tyre).toEqual({ compound: 'HARD', isNew: false, age: 12, stints: 2 });
    expect(nor.positionsGained).toBe(2);
    expect(rows[0]!.inPit).toBe(true);
    expect(rows[0]!.sectors[0]!.segments).toEqual(['pit']);
  });

  it('leaves out the medical and safety cars a test lists among the drivers', () => {
    const test = applyEvents(s, [
      {
        t: 2,
        topic: 'DriverList',
        data: { '241': { Tla: 'FM1', Line: 23 }, '251': { Tla: 'SC1', Line: 24 } },
      },
      { t: 2, topic: 'TimingData', data: { Lines: { '241': { Line: 23 }, '251': { Line: 24 } } } },
    ]);
    expect(selectDriverRows(test).map((r) => r.tla)).toEqual(['RUS', 'NOR']);
  });

  it('lists race control newest first', () => {
    expect(selectRaceControl(s).map((m) => m.Message)).toEqual(['DRS ENABLED', 'GREEN LIGHT']);
  });

  it('extrapolates the session clock', () => {
    expect(selectRemaining(s, t + 90_000)).toBe(3600_000 - 90_000);
  });

  it('computes stint lap ranges', () => {
    expect(selectStints(s)['1']).toEqual([
      { compound: 'MEDIUM', isNew: true, startLap: 1, endLap: 20, startAge: 0 },
      { compound: 'HARD', isNew: false, startLap: 21, endLap: 29, startAge: 3 },
    ]);
  });
});

describe('selectYellowSectors', () => {
  it('tracks sector flags until cleared', async () => {
    const { selectYellowSectors } = await import('./selectors');
    const msgs = [
      { Flag: 'YELLOW', Scope: 'Sector', Sector: 4 },
      { Flag: 'DOUBLE YELLOW', Scope: 'Sector', Sector: 5 },
      { Flag: 'CLEAR', Scope: 'Sector', Sector: 4 },
    ];
    const s = applyEvents(createState(), [
      { t, topic: 'RaceControlMessages', data: { Messages: msgs }, full: true },
    ]);
    expect([...selectYellowSectors(s)]).toEqual([[5, 'double']]);
    const cleared = applyEvents(s, [
      { t, topic: 'RaceControlMessages', data: { Messages: { '3': { Flag: 'CLEAR', Scope: 'Track' } } } },
    ]);
    expect(selectYellowSectors(cleared).size).toBe(0);
  });
});

describe('selectSessionEnd', () => {
  const ev = (dt: number, topic: FeedEvent['topic'], data: unknown): FeedEvent => ({
    t: t + dt,
    topic,
    data,
  });
  const info = (type: string) =>
    ev(0, 'SessionInfo', {
      Type: type,
      Name: type,
      EndDate: '2026-10-25T16:00:00',
      GmtOffset: '-05:00:00',
    });

  it('uses the timetable before the start and the clock once it runs', () => {
    const before = applyEvents(createState(), [
      info('Practice'),
      ev(0, 'ExtrapolatedClock', {
        Utc: '2026-10-25T20:00:00Z',
        Remaining: '01:00:00',
        Extrapolating: false,
      }),
    ]);
    expect(selectSessionEnd(before, t)).toEqual({ t: Date.UTC(2026, 9, 25, 21), kind: 'scheduled' });
    const running = applyEvents(before, [
      ev(60_000, 'SessionStatus', { Status: 'Started' }),
      ev(60_000, 'ExtrapolatedClock', { Utc: '2026-10-25T20:01:00Z', Extrapolating: true }),
    ]);
    expect(selectSessionEnd(running, t + 120_000)).toEqual({ t: t + 60_000 + 3600_000, kind: 'clock' });
    // Stopped under a red flag, the end moves later with every minute.
    const red = applyEvents(running, [
      ev(600_000, 'ExtrapolatedClock', {
        Utc: '2026-10-25T20:10:00Z',
        Remaining: '00:51:00',
        Extrapolating: false,
      }),
    ]);
    expect(selectSessionEnd(red, t + 900_000)!.t).toBe(t + 900_000 + 51 * 60_000);
    const over = applyEvents(running, [ev(4000_000, 'SessionStatus', { Status: 'Finished' })]);
    expect(selectSessionEnd(over, t + 4000_000)).toBeUndefined();
  });

  it('expects a race to reach its distance at the leader’s pace', () => {
    let s = applyEvents(createState(), [
      info('Race'),
      ev(0, 'SessionStatus', { Status: 'Started' }),
      ev(0, 'ExtrapolatedClock', { Utc: '2026-10-25T20:00:00Z', Remaining: '02:00:00', Extrapolating: true }),
      ev(0, 'LapCount', { CurrentLap: 7, TotalLaps: 10 }),
      ev(0, 'TimingData', { Lines: { '44': { Position: '1' } } }),
    ]);
    const laps: LapRecord[] = Array.from({ length: 6 }, (_, i) => ({
      lap: i + 1,
      t: t + (i + 1) * 90_000,
      time: i === 0 ? 95_000 : 90_000,
      sectors: [],
    }));
    s = { ...s, derived: { ...s.derived, laps: { '44': laps } } };
    expect(selectSessionEnd(s, t + 600_000)).toEqual({ t: t + 6 * 90_000 + 4 * 90_000, kind: 'laps' });
  });
});

describe('startingGrid', () => {
  it('orders grid slots and keeps pit lane starters apart', () => {
    const s = applyEvents(createState(), [
      ...events,
      {
        t,
        topic: 'TimingAppData',
        data: { Lines: { '63': { GridPos: '1' }, '1': { GridPos: '0' } } },
      },
    ]);
    const grid = startingGrid(selectDriverRows(s))!;
    expect(grid.slots.map((r) => r.tla)).toEqual(['RUS']);
    expect(grid.pitLane.map((r) => r.tla)).toEqual(['NOR']);
    expect(startingGrid([])).toBeUndefined();
  });
});
