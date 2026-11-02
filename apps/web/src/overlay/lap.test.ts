import type { InProgressLap, LapRecord } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import {
  autoCars,
  HOLD_MS,
  LAP_LIMIT,
  lapLimit,
  lapView,
  sessionEnd,
  splitGap,
  standing,
  type LapContext,
  type LapView,
} from './lap';

const onTrack = { inPit: false, retired: false, stopped: false };
// The session's best sectors: a 1:30 lap.
const best = [30_000, 35_000, 25_000];
const quali = (now: number, extra: Partial<LapContext> = {}): LapContext => ({
  race: false,
  best,
  now,
  ...extra,
});
const lap = (startT: number, sectors: (number | undefined)[] = [], extra: Partial<InProgressLap> = {}) => ({
  lap: 3,
  startT,
  sectors,
  ...extra,
});
// A lap done at t = 100 s.
const done = (time: number, extra: Partial<LapRecord> = {}): LapRecord => ({
  lap: 2,
  t: 100_000,
  time,
  sectors: [time * 0.33, time * 0.39, time * 0.28],
  ...extra,
});

describe('the lap card', () => {
  it('runs a flying lap from the line, and not an out-lap or a car in the pits', () => {
    const out = done(130_000, { pitOut: true });
    expect(lapView(onTrack, lap(100_000), out, quali(112_340))).toEqual({
      kind: 'running',
      ms: 12_340,
      sectors: [],
      startT: 100_000,
    });
    expect(lapView(onTrack, lap(100_000, [], { pitOut: true }), undefined, quali(110_000))).toBeUndefined();
    expect(lapView({ ...onTrack, inPit: true }, lap(100_000), out, quali(110_000))).toBeUndefined();
    expect(lapView({ ...onTrack, stopped: true }, lap(100_000), out, quali(110_000))).toBeUndefined();
  });

  it('drops a lap that falls off the pace: a cool-down, or a lap given up', () => {
    // Sector 1 not done 10 % after the best one would have been.
    expect(lapView(onTrack, lap(100_000), undefined, quali(132_000))).toBeDefined();
    expect(lapView(onTrack, lap(100_000), undefined, quali(134_000))).toBeUndefined();
    // A slow sector 2 ends it, though the lap is still young.
    expect(lapView(onTrack, lap(100_000, [30_100, 40_000]), undefined, quali(171_000))).toBeUndefined();
    expect(lapView(onTrack, lap(100_000, [30_100, 35_200]), undefined, quali(171_000))?.kind).toBe('running');
  });

  it("shows a pushed lap's time for a few seconds, the next lap once it is another push", () => {
    const pushed = done(90_200);
    expect(lapView(onTrack, lap(100_000), pushed, quali(103_000))).toEqual({
      kind: 'done',
      ms: 90_200,
      sectors: pushed.sectors,
      // Begun 90.2 s before the line.
      startT: 9_800,
    });
    // Then nothing while the next lap may be a cool-down,
    expect(lapView(onTrack, lap(100_000), pushed, quali(100_000 + HOLD_MS))).toBeUndefined();
    expect(lapView(onTrack, lap(100_000), pushed, quali(125_000))).toBeUndefined();
    // and the lap running once its sector 1 shows another push; a cool-down's does not.
    expect(lapView(onTrack, lap(100_000, [30_050]), pushed, quali(131_000))?.kind).toBe('running');
    expect(lapView(onTrack, lap(100_000, [41_000]), pushed, quali(142_000))).toBeUndefined();
    // A cool-down before is no lap time to hold: the push after it runs from the line.
    expect(lapView(onTrack, lap(100_000), done(120_000), quali(103_000))?.kind).toBe('running');
  });

  it('does not run laps begun after the flag', () => {
    const c = quali(110_000, { endedAt: 95_000 });
    expect(lapView(onTrack, lap(100_000), undefined, c)).toBeUndefined();
    // The last lap before the flag still gets its moment.
    expect(lapView(onTrack, lap(100_000), done(90_000), { ...c, now: 102_000 })?.kind).toBe('done');
    expect(
      lapView(onTrack, lap(100_000), done(90_000), quali(100_000 + HOLD_MS, { endedAt: 95_000 })),
    ).toBeUndefined();
  });

  it('in a race runs every lap, however slow, with the last one for a moment after the line', () => {
    const race = (now: number) => quali(now, { race: true });
    expect(lapView(onTrack, lap(100_000), done(140_000), race(102_000))?.kind).toBe('done');
    expect(lapView(onTrack, lap(100_000), done(140_000), race(100_000 + HOLD_MS))?.kind).toBe('running');
    // Behind the safety car, and on the out-lap after a stop.
    expect(lapView(onTrack, lap(100_000), undefined, race(150_000))?.kind).toBe('running');
    expect(lapView(onTrack, lap(100_000, [], { pitOut: true }), undefined, race(110_000))?.kind).toBe(
      'running',
    );
    expect(lapView({ ...onTrack, inPit: true }, lap(100_000), undefined, race(110_000))).toBeUndefined();
  });

  it('gives up on a lap that runs twice as long as the best: the car, or the session, has stopped', () => {
    const race = (now: number) => quali(now, { race: true });
    // The best sectors make a 1:30 lap: three minutes is the most.
    expect(lapView(onTrack, lap(100_000), undefined, race(100_000 + 180_000))?.kind).toBe('running');
    expect(lapView(onTrack, lap(100_000), undefined, race(100_000 + 180_001))).toBeUndefined();
    // A session stopped hours ago with the lap still open.
    expect(lapView(onTrack, lap(100_000), undefined, race(100_000 + 3 * 3_600_000))).toBeUndefined();
    expect(lapLimit(90_000)).toBe(90_000 * LAP_LIMIT);
    expect(lapLimit(undefined)).toBe(300_000);
  });

  it('knows when the session, or a part of qualifying, stopped', () => {
    expect(sessionEnd([])).toBeUndefined();
    expect(sessionEnd([{ t: 1, status: 'Inactive' }])).toBeUndefined();
    expect(sessionEnd([{ t: 1, status: 'Started' }])).toBeUndefined();
    const q1 = [
      { t: 1, status: 'Started' },
      { t: 2, status: 'Finished' },
      { t: 3, status: 'Inactive' },
    ];
    expect(sessionEnd(q1)).toBe(2);
    expect(sessionEnd([...q1, { t: 4, status: 'Started' }])).toBeUndefined();
    // Never seen running, only over (the server came after it): over from the first word of it.
    expect(
      sessionEnd([
        { t: 5, status: 'Finished' },
        { t: 6, status: 'Ends' },
      ]),
    ).toBe(5);
  });

  it('compares a lap being driven with the fastest at its last split', () => {
    const fastest = [28_000, 33_000, 24_000];
    expect(splitGap([], fastest)).toBeUndefined();
    // A tenth up after sector 1, then a tenth and a half down over both.
    expect(splitGap([27_900], fastest)).toEqual({ at: 1, ms: -100 });
    expect(splitGap([27_900, 33_250], fastest)).toEqual({ at: 2, ms: 150 });
    // The line is the lap's time, not a split.
    expect(splitGap([27_900, 33_250, 24_000], fastest)).toEqual({ at: 2, ms: 150 });
    // Without the reference's sector, no comparison there.
    expect(splitGap([27_900, 33_250], [28_000])).toEqual({ at: 1, ms: -100 });
  });

  it('puts a lap done among the others: its place, and the gap to the fastest', () => {
    expect(standing(90_500, [90_000, 91_000, 92_000])).toEqual({ position: 2, gap: 500 });
    // A new fastest: P1, so much quicker than the last.
    expect(standing(89_800, [90_000, 91_000])).toEqual({ position: 1, gap: -200 });
    // The same time as another: behind the one who set it first.
    expect(standing(90_000, [90_000])).toEqual({ position: 2, gap: 0 });
    // The first time of all.
    expect(standing(90_000, [])).toEqual({ position: 1, gap: undefined });
  });

  it('picks three cars on a timed lap: the player and favourites first, then whoever began first', () => {
    const car = (tla: string, startT: number, rank = 2) => ({
      tla,
      rank,
      view: { kind: 'running', ms: 0, sectors: [], startT } satisfies LapView,
    });
    const tlas = (list: { tla: string }[]) => list.map((c) => c.tla);
    const early = [car('ALO', 10), car('SAI', 20), car('OCO', 30)];
    // A fourth car waits for a place; the cards already up stay.
    expect(tlas(autoCars([...early, car('GAS', 40)], 3))).toEqual(['ALO', 'SAI', 'OCO']);
    // A favourite takes the place of the latest, shown in the order the laps began.
    expect(tlas(autoCars([...early, car('NOR', 40, 1)], 3))).toEqual(['ALO', 'SAI', 'NOR']);
    expect(tlas(autoCars([...early, car('YOU', 50, 0), car('NOR', 40, 1)], 3))).toEqual([
      'ALO',
      'NOR',
      'YOU',
    ]);
  });
});
