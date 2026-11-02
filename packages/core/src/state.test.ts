import { describe, expect, it } from 'vitest';
import { applyEvents, createState, pointKey } from './state';
import type { FeedEvent } from './types';

const T0 = Date.UTC(2026, 9, 25, 20, 0, 0);
const at = (s: number) => T0 + s * 1000;

function ev(s: number, topic: FeedEvent['topic'], data: unknown, full = false): FeedEvent {
  return { t: at(s), topic, data, ...(full ? { full } : {}) };
}

// Shapes follow messages captured from the live feed.
const snapshot: FeedEvent[] = [
  ev(0, 'TrackStatus', { Status: '1', Message: 'AllClear', _kf: true }, true),
  ev(
    0,
    'TimingAppData',
    {
      Lines: {
        '63': { GridPos: '5', Stints: [{ Compound: 'MEDIUM', New: 'true', TotalLaps: 28, StartLaps: 0 }] },
      },
    },
    true,
  ),
  ev(
    0,
    'TimingData',
    {
      Lines: {
        '63': {
          Line: 8,
          Position: '8',
          NumberOfLaps: 28,
          GapToLeader: '+31.231',
          IntervalToPositionAhead: { Value: '+2.713' },
          Sectors: [{ Value: '26.5' }, { Value: '39.7' }, { Value: '' }],
          LastLapTime: { Value: '1:40.100' },
        },
      },
    },
    true,
  ),
];

const lap29: FeedEvent[] = [
  ev(10, 'TimingData', {
    Lines: {
      '63': { NumberOfLaps: 29, Sectors: { '2': { Value: '33.847' } }, LastLapTime: { Value: '1:39.928' } },
    },
  }),
  ev(11, 'TimingData', { Lines: { '63': { Sectors: { '2': { PreviousValue: '33.847' } } } } }),
  ev(36, 'TimingData', {
    Lines: { '63': { Sectors: { '0': { Value: '26.468' }, '1': { Value: '' }, '2': { Value: '' } } } },
  }),
  ev(76, 'TimingData', { Lines: { '63': { Sectors: { '1': { Value: '39.601' } } } } }),
];

describe('applyEvent', () => {
  it('replaces topics on full events and merges deltas', () => {
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(1, 'TimingData', { Lines: { '63': { Position: '7' } } }),
    ]);
    expect(s.topics.TimingData?.Lines?.['63']?.Position).toBe('7');
    expect(s.topics.TimingData?.Lines?.['63']?.NumberOfLaps).toBe(28);
    expect(s.t).toBe(at(1));
  });

  it('records completed laps, sectors and timing points', () => {
    const s = applyEvents(createState(), [...snapshot, ...lap29]);
    const laps = s.derived.laps['63']!;
    expect(laps).toHaveLength(1);
    expect(laps[0]).toMatchObject({
      lap: 29,
      t: at(10),
      time: 99928,
      position: 8,
      compound: 'MEDIUM',
      tyreAge: 28,
    });
    expect(laps[0]!.sectors[2]).toBe(33847);
    expect(s.derived.inProgress['63']).toMatchObject({ lap: 30, sectors: [26468, 39601] });
    const pts = s.derived.points['63']!;
    expect(pts[pointKey(29, 2)]).toBe(at(10));
    expect(pts[pointKey(30, 0)]).toBe(at(36));
    expect(pts[pointKey(30, 1)]).toBe(at(76));
  });

  it('fills a lap time that arrives after the lap count', () => {
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(10, 'TimingData', { Lines: { '63': { NumberOfLaps: 29 } } }),
      ev(10.2, 'TimingData', {
        Lines: { '63': { LastLapTime: { Value: '1:39.500' }, Sectors: { '2': { Value: '33.1' } } } },
      }),
    ]);
    expect(s.derived.laps['63']![0]).toMatchObject({ lap: 29, time: 99500 });
    expect(s.derived.laps['63']![0]!.sectors[2]).toBe(33100);
  });

  it('tracks pit stops across in-lap, out-lap, lane time and new compound', () => {
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(5, 'TimingData', { Lines: { '63': { InPit: true, NumberOfPitStops: 1 } } }),
      ev(10, 'TimingData', { Lines: { '63': { NumberOfLaps: 29, LastLapTime: { Value: '1:58.000' } } } }),
      ev(20, 'TimingData', { Lines: { '63': { InPit: false, PitOut: true } } }),
      ev(21, 'PitLaneTimeCollection', {
        PitTimes: { '63': { RacingNumber: '63', Duration: '23.9', Lap: '29' } },
      }),
      ev(22, 'TimingAppData', {
        Lines: { '63': { Stints: { '1': { Compound: 'HARD', New: 'true', TotalLaps: 0, StartLaps: 0 } } } },
      }),
      ev(30, 'PitLaneTimeCollection', { PitTimes: { _deleted: ['63'] } }),
      ev(110, 'TimingData', { Lines: { '63': { NumberOfLaps: 30, LastLapTime: { Value: '1:42.000' } } } }),
    ]);
    expect(s.derived.pitStops['63']).toEqual([
      {
        lap: 29,
        inT: at(5),
        outT: at(20),
        laneMs: 23900,
        compoundBefore: 'MEDIUM',
        compoundAfter: 'HARD',
        stintsBefore: 1,
      },
    ]);
    const laps = s.derived.laps['63']!;
    expect(laps[0]).toMatchObject({ lap: 29, pitIn: true });
    expect(laps[1]).toMatchObject({ lap: 30, pitOut: true, compound: 'HARD' });
  });

  it('ignores pit lane visits outside the running session and records lap 1', () => {
    const s = applyEvents(createState(), [
      ev(0, 'SessionStatus', { Status: 'Inactive' }, true),
      ev(0, 'TimingData', { Lines: { '12': { Line: 1, Position: '1', InPit: true } } }, true),
      ev(5, 'TimingData', { Lines: { '12': { InPit: false } } }),
      ev(60, 'TimingData', { Lines: { '12': { InPit: true } } }),
      ev(120, 'TimingData', { Lines: { '12': { InPit: false } } }),
      ev(200, 'SessionStatus', { Status: 'Started' }),
      ev(300, 'TimingData', { Lines: { '12': { NumberOfLaps: 1, GapToLeader: '' } } }),
      ev(400, 'TimingData', { Lines: { '12': { NumberOfLaps: 2, LastLapTime: { Value: '1:40.000' } } } }),
      ev(5000, 'SessionStatus', { Status: 'Finished' }),
      ev(5100, 'TimingData', { Lines: { '12': { InPit: true } } }),
    ]);
    expect(s.derived.pitStops['12'] ?? []).toEqual([]);
    expect(s.derived.laps['12']!.map((l) => [l.lap, l.time, l.pitOut])).toEqual([
      [1, undefined, undefined],
      [2, 100_000, undefined],
    ]);
  });

  it('picks up the new compound when it arrives after the stint', () => {
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(5, 'TimingData', { Lines: { '63': { InPit: true } } }),
      ev(20, 'TimingAppData', { Lines: { '63': { Stints: { '1': { TotalLaps: 0, StartLaps: 0 } } } } }),
      ev(25, 'TimingAppData', { Lines: { '63': { Stints: { '1': { Compound: 'SOFT', New: 'true' } } } } }),
    ]);
    expect(s.derived.pitStops['63']![0]!.compoundAfter).toBe('SOFT');
  });

  it('logs track status, keeps the worst status per lap, and lap starts', () => {
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(3, 'TrackStatus', { Status: '4', Message: 'SCDeployed' }),
      ev(4, 'LapCount', { CurrentLap: 29 }),
      ev(6, 'TrackStatus', { Status: '1', Message: 'AllClear' }),
      ev(10, 'TimingData', { Lines: { '63': { NumberOfLaps: 29 } } }),
    ]);
    expect(s.derived.trackStatusLog.map((x) => x.status)).toEqual(['1', '4', '1']);
    expect(s.derived.lapStarts).toEqual([{ lap: 29, t: at(4) }]);
    expect(s.derived.laps['63']![0]!.trackStatus).toBe('4');
  });

  it('takes a message F1 marks as a keyframe as the topic’s whole state', () => {
    // As F1 reset the timing before the 2026 Mexico City race: an empty table, not an update.
    const s = applyEvents(createState(), [
      ...snapshot,
      ev(60, 'TimingData', { Lines: {}, Withheld: false, _kf: true }),
      ev(61, 'PitLaneTimeCollection', { PitTimes: {}, _kf: true }),
    ]);
    expect(s.topics.TimingData).toEqual({ Lines: {}, Withheld: false });
    expect(s.topics.PitLaneTimeCollection).toEqual({ PitTimes: {} });
    // Other topics are untouched, and updates merge again afterwards.
    expect(s.topics.TimingAppData?.Lines?.['63']?.GridPos).toBe('5');
    const next = applyEvents(s, [ev(62, 'TimingData', { Lines: { '63': { NumberOfLaps: 1 } } })]);
    expect(next.topics.TimingData?.Lines).toEqual({ '63': { NumberOfLaps: 1 } });
  });

  it('leaves earlier states untouched', () => {
    const a = applyEvents(createState(), snapshot);
    const b = applyEvents(a, lap29);
    expect(a.derived.laps['63']).toEqual([]);
    expect(b.derived.laps['63']).toHaveLength(1);
    expect(a.topics.TimingData?.Lines?.['63']?.NumberOfLaps).toBe(28);
  });
});

it('keeps the first retirement report time until a correction clears it', () => {
  const retired = applyEvents(createState(), [
    ev(1, 'TimingData', { Lines: { '1': { Retired: true } } }),
    ev(2, 'TimingData', { Lines: { '1': { Retired: true } } }),
  ]);
  expect(retired.derived.retiredAt?.['1']).toBe(at(1));
  const corrected = applyEvents(retired, [ev(3, 'TimingData', { Lines: { '1': { Retired: false } } })]);
  expect(corrected.derived.retiredAt?.['1']).toBeUndefined();
});
