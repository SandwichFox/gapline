import type { Moment } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { followed, highlightJump, smartSpeed, watchWindows } from './replay-guide';

const m = (kind: Moment['kind'], t: number, cars: string[] = [], knownAt?: number): Moment => ({
  kind,
  t,
  cars,
  ...(knownAt !== undefined ? { knownAt } : {}),
});

describe('replay guide', () => {
  it('keeps only the moments about the driver followed', () => {
    const list = [m('overtake', 1, ['AAA', 'BBB']), m('pit', 2, ['CCC']), m('sc', 3)];
    expect(followed(list, 'BBB')).toHaveLength(1);
    expect(followed(list, undefined)).toHaveLength(3);
  });

  it('joins moments close together into one stretch to watch', () => {
    const w = watchWindows([m('pit', 0), m('pit', 10_000), m('sc', 100_000)]);
    expect(w).toEqual([
      { from: 0, to: 40_000 },
      { from: 100_000, to: 120_000 },
    ]);
  });

  it('watches a pass until it is known, but not for ever', () => {
    expect(watchWindows([m('overtake', 0, [], 60_000)])[0]!.to).toBe(64_000);
    expect(watchWindows([m('overtake', 0, [], 500_000)])[0]!.to).toBe(110_000);
  });

  it('jumps from a quiet stretch to the next one to watch, not within one', () => {
    const w = [
      { from: 10_000, to: 20_000 },
      { from: 50_000, to: 60_000 },
    ];
    expect(highlightJump(w, 0)).toBe(10_000);
    expect(highlightJump(w, 15_000)).toBeUndefined();
    expect(highlightJump(w, 25_000)).toBe(50_000);
    expect(highlightJump(w, 70_000)).toBeUndefined();
  });

  it('plays quiet stretches faster and slows down ahead of the next moment', () => {
    const w = [{ from: 600_000, to: 620_000 }];
    expect(smartSpeed(w, 0, 1)).toBe(4);
    // 6 s of real time at 4× before it.
    expect(smartSpeed(w, 600_000 - 20_000, 1)).toBe(1);
    expect(smartSpeed(w, 610_000, 1)).toBe(1);
    expect(smartSpeed(w, 0, 8)).toBe(16);
    expect(smartSpeed(w, 0, 16)).toBe(16);
  });
});
