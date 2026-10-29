import type { InProgressLap, LapRecord } from '@f1dash/core';
import { describe, expect, it } from 'vitest';
import { HOLD_MS, lapView, sessionEnd, type LapContext } from './lap';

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

  it("holds a pushed lap's time until the next lap shows it is another push", () => {
    const pushed = done(90_200);
    // Over the line, and well into the next lap until its first sector.
    expect(lapView(onTrack, lap(100_000), pushed, quali(120_000))).toEqual({
      kind: 'done',
      ms: 90_200,
      sectors: pushed.sectors,
    });
    // A cool-down: gone once its sector 1 is overdue.
    expect(lapView(onTrack, lap(100_000), pushed, quali(140_000))).toBeUndefined();
    // Another push: running once its sector 1 is in.
    expect(lapView(onTrack, lap(100_000, [30_050]), pushed, quali(131_000))?.kind).toBe('running');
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
  });
});
