import type { TowerReading } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { keep } from './use-tower-scan';

const reading = (at: number, ms: number, lap = 5): TowerReading => ({
  at,
  lap,
  rows: [{ num: '1' }, { num: '4', ms }],
});

describe('keep', () => {
  it('keeps the first and latest picture of a run of the same tower', () => {
    let r = [reading(0, 1000)];
    for (const at of [1, 2, 3]) r = keep(r, reading(at, 1000));
    expect(r.map((x) => x.at)).toEqual([0, 3]);
    r = keep(r, reading(4, 1200));
    r = keep(r, reading(5, 1200));
    r = keep(r, reading(6, 1200));
    expect(r.map((x) => x.at)).toEqual([0, 3, 4, 6]);
  });

  it('counts a new lap as a change', () => {
    const r = keep(keep([reading(0, 1000)], reading(1, 1000)), reading(2, 1000, 6));
    expect(r.map((x) => x.at)).toEqual([0, 1, 2]);
  });
});
