import { describe, expect, it } from 'vitest';
import { steerAngle } from './steering';

describe('steerAngle', () => {
  it('is straight ahead on a straight line', () => {
    expect(steerAngle([0, 0], [0, 10], [0, 20])).toBeCloseTo(0, 6);
  });

  it('turns left on a left-hand curve and right on a right-hand one', () => {
    // A circle of radius 50 m, driven anticlockwise (to the left).
    const at = (deg: number): [number, number] => [
      50 * Math.cos((deg * Math.PI) / 180),
      50 * Math.sin((deg * Math.PI) / 180),
    ];
    const left = steerAngle(at(0), at(10), at(20))!;
    expect(left).toBeCloseTo(Math.atan(3.4 / 50), 3);
    expect(steerAngle(at(20), at(10), at(0))).toBeCloseTo(-left, 6);
  });

  it('stops at full lock, and gives no angle when the car hardly moves', () => {
    expect(steerAngle([0, 0], [1, 1], [2, 0])).toBeCloseTo(-0.38, 6);
    expect(steerAngle([0, 0], [0, 0.1], [0, 0.2])).toBeUndefined();
  });
});
