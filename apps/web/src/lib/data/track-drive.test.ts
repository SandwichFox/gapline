import { describe, expect, it } from 'vitest';
import { headingAt, pointAt, stretch, trackLap, turnTowards } from './track-drive';

// A square about 1.1 km a side on the equator, driven anticlockwise: east, north, west, south.
const D = 0.01;
const square: [number, number][] = [
  [0, 0],
  [D, 0],
  [D, D],
  [0, D],
];

describe('trackLap', () => {
  it('closes the lap and measures it', () => {
    const lap = trackLap(square)!;
    expect(lap.points).toHaveLength(5);
    expect(lap.points.at(-1)).toEqual([0, 0]);
    expect(lap.length).toBeCloseTo(4 * 1111.95, 0);
  });

  it('has no lap for too few points', () => {
    expect(trackLap(undefined)).toBeUndefined();
    expect(trackLap([[1, 1]])).toBeUndefined();
    expect(trackLap([[1, 1], [1, 1]])).toBeUndefined();
  });
});

describe('pointAt and headingAt', () => {
  const lap = trackLap(square)!;
  const side = lap.length / 4;

  it('goes round the lap, and on past the finish', () => {
    expect(pointAt(lap, side / 2)[0]).toBeCloseTo(D / 2, 6);
    expect(pointAt(lap, side * 1.5)).toEqual([expect.closeTo(D, 6), expect.closeTo(D / 2, 6)]);
    expect(pointAt(lap, lap.length + side / 2)[0]).toBeCloseTo(D / 2, 6);
    expect(pointAt(lap, -side / 2)).toEqual([0, expect.closeTo(D / 2, 6)]);
  });

  it('points the way the lap goes', () => {
    expect(headingAt(lap, 100)).toBeCloseTo(90, 3);
    expect(headingAt(lap, side + 100)).toBeCloseTo(0, 3);
    expect(headingAt(lap, side * 2 + 100)).toBeCloseTo(-90, 3);
    expect(Math.abs(headingAt(lap, side * 3 + 100))).toBeCloseTo(180, 3);
  });
});

describe('stretch', () => {
  const lap = trackLap(square)!;
  const side = lap.length / 4;

  it('runs from behind the car up to it, through the corners between', () => {
    const s = stretch(lap, side * 1.5, side);
    expect(s).toHaveLength(3);
    expect(s[0]![0]).toBeCloseTo(D / 2, 6);
    expect(s[1]).toEqual([D, 0]);
    expect(s[2]![1]).toBeCloseTo(D / 2, 6);
  });

  it('crosses the finish', () => {
    const s = stretch(lap, side / 2, side);
    expect(s.map((p) => p.map((v) => Math.round(v / D * 2) / 2))).toEqual([
      [0, 0.5],
      [0, 0],
      [0.5, 0],
    ]);
  });

  it('stays within one segment for a short trail', () => {
    expect(stretch(lap, side / 2, 10)).toHaveLength(2);
  });
});

describe('turnTowards', () => {
  it('turns the short way round', () => {
    expect(turnTowards(350, 10, 0.5)).toBeCloseTo(360);
    expect(turnTowards(10, 350, 0.5)).toBeCloseTo(0);
    expect(turnTowards(0, 90, 1)).toBeCloseTo(90);
  });
});
