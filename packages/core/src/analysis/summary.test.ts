import { describe, expect, it } from 'vitest';
import { applyEvents, createState } from '../state/state';
import { summarizeSession } from './summary';
import type { FeedEvent } from '../state/types';

const T0 = Date.UTC(2026, 9, 25, 20);
const ev = (s: number, topic: FeedEvent['topic'], data: unknown): FeedEvent => ({
  t: T0 + s * 1000,
  topic,
  data,
});

/** A three-car race at its end: COL first, RUS second with five seconds not served, LIN third. */
const race = applyEvents(createState(), [
  ev(0, 'SessionInfo', { Key: 1, Name: 'Race', Type: 'Race', Path: '2026/x/Race/' }),
  ev(0, 'DriverList', {
    '43': { Tla: 'COL', FullName: 'Franco COLAPINTO', TeamName: 'Alpine', TeamColour: '00A1E8' },
    '63': { Tla: 'RUS', FullName: 'George RUSSELL', TeamName: 'Mercedes', TeamColour: '27F4D2' },
    '41': { Tla: 'LIN', FullName: 'Arvid LINDBLAD', TeamName: 'Racing Bulls', TeamColour: '6692FF' },
  }),
  ev(0, 'TimingAppData', {
    Lines: {
      '43': {
        GridPos: '3',
        Stints: [
          { Compound: 'MEDIUM', StartLaps: 0, TotalLaps: 20 },
          { Compound: 'HARD', StartLaps: 0, TotalLaps: 36 },
        ],
      },
      '63': { GridPos: '1', Stints: [{ Compound: 'HARD', StartLaps: 0, TotalLaps: 56 }] },
      '41': { GridPos: '2', Stints: [{ Compound: 'SOFT', StartLaps: 0, TotalLaps: 56 }] },
    },
  }),
  ev(10, 'RaceControlMessages', {
    Messages: [
      {
        Utc: '2026-10-25T20:30:00Z',
        Category: 'Other',
        Message:
          'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE',
      },
    ],
  }),
  ev(20, 'TimingData', {
    Lines: {
      '43': {
        Position: '1',
        Line: 1,
        NumberOfLaps: 56,
        GapToLeader: 'LAP 56',
        NumberOfPitStops: 1,
        BestLapTime: { Value: '1:37.900' },
      },
      '63': {
        Position: '2',
        Line: 2,
        NumberOfLaps: 56,
        GapToLeader: '+3.000',
        NumberOfPitStops: 0,
        BestLapTime: { Value: '1:38.100' },
      },
      '41': {
        Position: '3',
        Line: 3,
        NumberOfLaps: 56,
        GapToLeader: '+6.500',
        NumberOfPitStops: 0,
        BestLapTime: { Value: '1:38.500' },
      },
    },
  }),
]);

describe('the session summary', () => {
  it('classifies a race with the open penalties added, and says so', () => {
    const s = summarizeSession(race);
    expect(s.kind).toBe('race');
    expect(s.penaltiesApplied).toBe(true);
    // RUS's five seconds put LIN ahead.
    expect(s.result.map((r) => [r.position, r.tla, r.result])).toEqual([
      [1, 'COL', '56 laps'],
      [2, 'LIN', '+6.500'],
      [3, 'RUS', '+8.000'],
    ]);
    expect(s.result.find((r) => r.tla === 'RUS')?.penaltyMs).toBe(5000);
  });

  it('names the fastest lap, the tyres, the penalties, the movers and the last radio', () => {
    const s = summarizeSession(race);
    expect(s.fastest).toMatchObject({ tla: 'COL', time: '1:37.900' });
    expect(s.strategies.find((x) => x.tla === 'COL')?.stints.map((t) => t.compound)).toEqual([
      'MEDIUM',
      'HARD',
    ]);
    expect(s.penalties).toMatchObject([{ tla: 'RUS', penalty: '5 s', served: false }]);
    expect(s.movers.up.map((m) => [m.tla, m.from, m.to])).toEqual([['COL', 3, 1]]);
    // From the grid to where the timing has them.
    expect(s.movers.down.map((m) => [m.tla, m.from, m.to])).toEqual([
      ['RUS', 1, 2],
      ['LIN', 2, 3],
    ]);
  });
});
