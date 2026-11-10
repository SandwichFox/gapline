import { describe, expect, it } from 'vitest';
import { interpolatePos, interpolatePosSmooth, type PosSample } from './telemetry';

/** A car on a circle of 1 km radius at 50 m/s, sampled at uneven times (ms). */
const circle = (times: number[]): PosSample[] =>
  times.map((t) => {
    const a = (t / 1000) * 0.05;
    return [t, Math.cos(a) * 10_000, Math.sin(a) * 10_000, 0];
  });

const speed = (f: (t: number) => { x: number; y: number }, t: number) => {
  const p = f(t);
  const q = f(t + 10);
  return Math.hypot(q.x - p.x, q.y - p.y) / 10;
};

describe('smooth positions', () => {
  const samples = circle([0, 230, 510, 700, 1000, 1240, 1500]);

  it('passes through the samples and holds outside them', () => {
    for (const s of samples) {
      const p = interpolatePosSmooth(samples, s[0])!;
      expect(p.x).toBeCloseTo(s[1], 6);
      expect(p.y).toBeCloseTo(s[2], 6);
    }
    expect(interpolatePosSmooth(samples, -50)!.x).toBe(samples[0]![1]);
    expect(interpolatePosSmooth(samples, 9999)!.y).toBe(samples[6]![2]);
    expect(interpolatePosSmooth([], 0)).toBeUndefined();
  });

  it('keeps the speed steady across samples, where linear interpolation jumps', () => {
    const smooth = (t: number) => interpolatePosSmooth(samples, t)!;
    const linear = (t: number) => interpolatePos(samples, t)!;
    // Either side of the sample at 700 ms (the car does 0.5 units/ms).
    const jump = (f: typeof smooth) => Math.abs(speed(f, 705) - speed(f, 685));
    expect(jump(smooth)).toBeLessThan(0.002);
    // Between samples it follows the circle far better than the chord.
    const truth = circle([850])[0]!;
    const err = (f: typeof smooth) => Math.hypot(f(850).x - truth[1], f(850).y - truth[2]);
    expect(err(smooth)).toBeLessThan(err(linear) / 3);
  });

  it('is linear across a gap in the data', () => {
    const gappy: PosSample[] = [
      [0, 0, 0, 0],
      [100, 10, 0, 0],
      [5100, 20, 0, 0],
      [5200, 30, 0, 0],
    ];
    expect(interpolatePosSmooth(gappy, 2600)!.x).toBeCloseTo(15, 6);
  });
});
