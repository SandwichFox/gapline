import type { DriverRow, LapRecord } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { pickBattle } from './battle';

// The race order: position, code, gap to the leader and to the car ahead.
const order: [number, string, string, string][] = [
  [1, 'VER', 'LAP 30', 'LAP 30'],
  [2, 'NOR', '+4.000', '+4.000'],
  [3, 'PIA', '+4.600', '+0.600'],
  [4, 'LEC', '+9.000', '+4.400'],
  [5, 'HAM', '+9.800', '+0.800'],
  [6, 'RUS', '+11.500', '+1.700'],
  [7, 'ALO', '1L', '1L'],
];
const rows = (extra: Partial<Record<string, Partial<DriverRow>>> = {}): DriverRow[] =>
  order.map(
    ([position, tla, gapToLeader, interval]) =>
      ({
        num: tla,
        tla,
        position,
        gapToLeader,
        interval,
        inPit: false,
        retired: false,
        stopped: false,
        ...extra[tla],
      }) as DriverRow,
  );
const auto = { pair: [], favorites: [] };
const tlas = (b: ReturnType<typeof pickBattle>) => b && [b.ahead.tla, b.behind.tla];

describe('the battle widget', () => {
  it('by itself shows the highest-placed fight within a second, a favourite’s first', () => {
    expect(tlas(pickBattle(rows(), {}, auto))).toEqual(['NOR', 'PIA']);
    expect(pickBattle(rows(), {}, auto)?.gap).toEqual({ ms: 600 });
    expect(tlas(pickBattle(rows(), {}, { pair: [], favorites: ['HAM'] }))).toEqual(['LEC', 'HAM']);
    // A car in the pits fights no one.
    expect(tlas(pickBattle(rows({ PIA: { inPit: true } }), {}, auto))).toEqual(['LEC', 'HAM']);
  });

  it('follows one car to its closest fight, if it is within three seconds', () => {
    expect(tlas(pickBattle(rows(), {}, { pair: ['LEC'], favorites: [] }))).toEqual(['LEC', 'HAM']);
    expect(tlas(pickBattle(rows(), {}, { pair: ['RUS'], favorites: [] }))).toEqual(['HAM', 'RUS']);
    // The leader, four seconds clear.
    expect(pickBattle(rows(), {}, { pair: ['VER'], favorites: [] })).toBeUndefined();
  });

  it('shows two cars asked for in race order, whatever the gap', () => {
    const b = pickBattle(rows(), {}, { pair: ['RUS', 'NOR'], favorites: [] });
    expect(tlas(b)).toEqual(['NOR', 'RUS']);
    // Not next to each other: from their gaps to the leader.
    expect(b?.gap).toEqual({ ms: 7500 });
    expect(pickBattle(rows(), {}, { pair: ['HAM', 'ALO'], favorites: [] })?.gap).toEqual({ laps: 1 });
  });

  it('knows whether the gap closes, from where they crossed the line', () => {
    const lap = (n: number, t: number): LapRecord => ({ lap: n, t, sectors: [] });
    const laps = {
      NOR: [lap(28, 100_000), lap(29, 190_000), lap(30, 280_000)],
      // 1.2 s behind, then 0.9, then 0.6: closing 0.3 s a lap.
      PIA: [lap(28, 101_200), lap(29, 190_900), lap(30, 280_600)],
    };
    expect(pickBattle(rows(), laps, auto)?.closingMsPerLap).toBe(300);
  });
});
