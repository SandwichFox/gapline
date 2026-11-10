import { describe, expect, it } from 'vitest';
import { cumulativeDistance, miniSectorLayout } from './minisectors';

// A straight outline of 101 points, 10 units apart.
const x = Array.from({ length: 101 }, (_, i) => i * 10);
const y = x.map(() => 0);
const cum = cumulativeDistance(x, y);

describe('miniSectorLayout', () => {
  it('uses the outline data’s boundaries when the counts match', () => {
    expect(miniSectorLayout(cum, 4, [10, 30, 70, 100])).toEqual({
      ranges: [
        [0, 10],
        [10, 30],
        [30, 70],
        [70, 100],
      ],
      kind: 'exact',
    });
  });

  it('spreads them over a different count', () => {
    // Three known mini-sectors of 20, 20 and 60 units' worth; the feed has four.
    const layout = miniSectorLayout(cum, 4, [20, 40, 100])!;
    expect(layout.kind).toBe('resampled');
    // Boundaries at 3/4, 6/4 and 9/4 of the known ones: 15, 30 and 40 + 0.25 × 60 = 55.
    expect(layout.ranges).toEqual([
      [0, 15],
      [15, 30],
      [30, 55],
      [55, 100],
    ]);
  });

  it('falls back to equal lengths', () => {
    expect(miniSectorLayout(cum, 5)).toEqual({
      ranges: [
        [0, 20],
        [20, 40],
        [40, 60],
        [60, 80],
        [80, 100],
      ],
      kind: 'even',
    });
    // Boundaries out of order or far off in count are not used.
    expect(miniSectorLayout(cum, 5, [50, 40])!.kind).toBe('even');
    expect(miniSectorLayout(cum, 10, [50, 100])!.kind).toBe('even');
    expect(miniSectorLayout(cum, 0)).toBeUndefined();
  });
});
