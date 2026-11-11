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

  it('summarises qualifying part by part with cut-off margins', () => {
    const quali = applyEvents(createState(), [
      ev(0, 'SessionInfo', { Key: 2, Name: 'Qualifying', Type: 'Qualifying' }),
      ev(0, 'DriverList', {
        '4': { Tla: 'RIV', FullName: 'Alex RIVERA', TeamName: 'Aurora', TeamColour: '3671C6' },
        '7': { Tla: 'DUB', FullName: 'Jules DUBOIS', TeamName: 'Comet', TeamColour: 'E8002D' },
        '21': { Tla: 'SAN', FullName: 'Teo SANTOS', TeamName: 'Comet', TeamColour: 'E8002D' },
        '33': { Tla: 'OKA', FullName: 'Ren OKAFOR', TeamName: 'Nimbus', TeamColour: '27F4D2' },
      }),
      ev(10, 'TimingData', {
        NoEntries: [4, 3, 2],
        Lines: {
          '4': {
            Position: '1',
            Line: 1,
            BestLapTime: { Value: '1:27.300' },
            BestLapTimes: [{ Value: '1:27.700' }, { Value: '1:27.500' }, { Value: '1:27.300' }],
          },
          '7': {
            Position: '2',
            Line: 2,
            BestLapTime: { Value: '1:27.420' },
            BestLapTimes: [{ Value: '1:27.820' }, { Value: '1:27.620' }, { Value: '1:27.420' }],
          },
          '21': {
            Position: '3',
            Line: 3,
            BestLapTime: { Value: '1:27.880' },
            BestLapTimes: [{ Value: '1:28.080' }, { Value: '1:27.880' }, { Value: '' }],
          },
          '33': {
            Position: '4',
            Line: 4,
            BestLapTime: { Value: '1:28.220' },
            BestLapTimes: [{ Value: '1:28.220' }, { Value: '' }, { Value: '' }],
          },
        },
      }),
    ]);
    const s = summarizeSession(quali);
    expect(s.kind).toBe('quali');
    expect(
      s.qualiParts?.map((p) => [p.part, p.fastest?.tla, p.cutoff?.tla, p.firstOut?.tla, p.firstOut?.gap]),
    ).toEqual([
      [1, 'RIV', 'SAN', 'OKA', '+0.140'],
      [2, 'RIV', 'DUB', 'SAN', '+0.260'],
      [3, 'RIV', undefined, undefined, undefined],
    ]);
    expect(s.result.map((r) => [r.tla, r.result, r.gap, r.knockedOutIn, r.quali])).toEqual([
      ['RIV', '1:27.300', undefined, undefined, ['1:27.700', '1:27.500', '1:27.300']],
      ['DUB', '1:27.420', '+0.120', undefined, ['1:27.820', '1:27.620', '1:27.420']],
      ['SAN', '1:27.880', '+0.260', 2, ['1:28.080', '1:27.880', undefined]],
      ['OKA', '1:28.220', '+0.140', 1, ['1:28.220', undefined, undefined]],
    ]);
  });
});
