import { describe, expect, it } from 'vitest';
import { toMono16k } from './decode';

const tone = (rate: number, seconds: number, hz: number, amp = 1) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));

describe('toMono16k', () => {
  it('mixes the channels and resamples 48 kHz to 16 kHz', () => {
    const left = tone(48_000, 1, 440);
    const right = tone(48_000, 1, 440, 0.5);
    const out = toMono16k([left, right], 48_000);
    expect(out.length).toBe(16_000);
    // A 440 Hz tone keeps its level (0.75) through the box filter, give or take a little.
    const peak = Math.max(...out.map(Math.abs));
    expect(peak).toBeGreaterThan(0.7);
    expect(peak).toBeLessThanOrEqual(0.75);
  });

  it('removes what 16 kHz cannot carry', () => {
    // Nyquist at 48 kHz: alternating samples average out.
    const out = toMono16k([Float32Array.from({ length: 4800 }, (_, i) => (i % 2 ? 1 : -1))], 48_000);
    expect(Math.max(...out.map(Math.abs))).toBeLessThan(0.34);
  });

  it('handles 44.1 kHz and upsamples 8 kHz', () => {
    expect(toMono16k([tone(44_100, 1, 300)], 44_100).length).toBe(16_000);
    const up = toMono16k([Float32Array.from([0, 1, 0, -1])], 8_000);
    expect(Array.from(up)).toEqual([0, 0.5, 1, 0.5, 0, -0.5, -1, -1]);
    expect(toMono16k([new Float32Array(0)], 48_000).length).toBe(0);
  });
});
