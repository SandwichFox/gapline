import { describe, expect, it } from 'vitest';
import { selectDriverRows, selectRaceControl, selectRemaining, selectStints } from './selectors';
import { applyEvents, createState } from './state';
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
