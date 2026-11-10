import { describe, expect, it } from 'vitest';
import { pitStopStats } from './pitstats';
import type { PitStopRecord } from '../state/state';

const stop = (laneMs?: number, stopMs?: number): PitStopRecord => ({ lap: 10, inT: 0, laneMs, stopMs });

describe('pitStopStats', () => {
  const stops: Record<string, PitStopRecord[]> = {
    '1': [stop(21_000, 2_400), stop(21_400, 2_600)],
    '22': [stop(22_000, 3_000)],
    // A repair in the box and a drive-through-length visit with a timing glitch.
    '44': [stop(45_000, 25_000), stop(20_800, 900)],
    '63': [stop(21_600)],
  };
  const team = (num: string) => ({ '1': 'Red', '22': 'Red', '44': 'Silver', '63': 'Silver' })[num];

  it('averages lane and stationary times without repairs and glitches', () => {
    const { overall } = pitStopStats(stops, team);
    expect(overall.n).toBe(5);
    expect(overall.laneAvgMs).toBeCloseTo((21_000 + 21_400 + 22_000 + 20_800 + 21_600) / 5);
    expect(overall.laneBestMs).toBe(20_800);
    expect(overall.stopN).toBe(3);
    expect(overall.stopAvgMs).toBeCloseTo((2_400 + 2_600 + 3_000) / 3);
    expect(overall.stopBestMs).toBe(2_400);
  });

  it('groups by team with the field’s limits', () => {
    const { byTeam } = pitStopStats(stops, team);
    expect(byTeam.Red).toMatchObject({ n: 3, stopN: 3, stopBestMs: 2_400 });
    expect(byTeam.Silver).toMatchObject({ n: 2, stopN: 0, laneBestMs: 20_800 });
    expect(byTeam.Silver!.stopAvgMs).toBeUndefined();
  });

  it('copes with lane times only and with no stops', () => {
    expect(pitStopStats({ '1': [stop(21_000)] }, team).overall).toMatchObject({ n: 1, stopN: 0 });
    expect(pitStopStats({}, team).overall).toEqual({ n: 0, stopN: 0 });
  });
});
