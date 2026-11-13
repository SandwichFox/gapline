import { describe, expect, it } from 'vitest';
import { createCarClock } from './car-clock';

/**
 * A feed like F1's: a position sample every 250 ms, arriving in bursts every 750 ms, and the
 * playback clock set again from the server's every second, up to 60 ms off.
 */
function run(frames: number, opts: { speed?: number; frameMs?: number } = {}) {
  const speed = opts.speed ?? 1;
  const frameMs = opts.frameMs ?? 16.7;
  const clock = createCarClock();
  const out: { wall: number; t: number; newest: number }[] = [];
  let anchor = { t: 1_000_000, at: 0 };
  let seed = 7;
  const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 60;
  for (let i = 0; i < frames; i++) {
    const wall = i * frameMs;
    if (wall - anchor.at >= 1000) anchor = { t: 1_000_000 + wall * speed + jitter(), at: wall };
    const now = anchor.t + (wall - anchor.at) * speed;
    // What has arrived: samples up to the last burst, which came 750 ms (playback) apart.
    const burst = Math.floor((now - 1_000_000) / 750) * 750 + 1_000_000;
    const newest = Math.floor(burst / 250) * 250 - 100;
    const t = clock({ wall, now, newest, playing: true, speed });
    if (t !== undefined) out.push({ wall, t, newest });
  }
  return out;
}

describe('createCarClock', () => {
  it('has no time before there are samples', () => {
    const clock = createCarClock();
    expect(clock({ wall: 0, now: 5000, newest: undefined, playing: true, speed: 1 })).toBeUndefined();
  });

  it('runs steadily through bursty samples and a jittery playback clock', () => {
    const frames = run(1200).slice(300);
    for (let i = 1; i < frames.length; i++) {
      const dt = frames[i]!.wall - frames[i - 1]!.wall;
      const step = frames[i]!.t - frames[i - 1]!.t;
      // Never backwards, and never far off the wall clock's pace.
      expect(step).toBeGreaterThanOrEqual(dt * 0.75 - 1e-6);
      expect(step).toBeLessThanOrEqual(dt * 1.1 + 1e-6);
    }
  });

  it('stays behind the newest sample, so there is always one ahead to move towards', () => {
    const frames = run(1200).slice(300);
    for (const f of frames) expect(f.t).toBeLessThan(f.newest);
  });

  it('keeps pace at higher playback speeds', () => {
    const frames = run(1200, { speed: 4 }).slice(300);
    const first = frames[0]!;
    const last = frames[frames.length - 1]!;
    expect((last.t - first.t) / (last.wall - first.wall)).toBeCloseTo(4, 1);
    for (const f of frames) expect(f.t).toBeLessThan(f.newest);
  });

  it('jumps straight to a seek, and holds still while paused', () => {
    const clock = createCarClock();
    clock({ wall: 0, now: 10_000, newest: 9_900, playing: true, speed: 1 });
    const later = clock({ wall: 16, now: 500_000, newest: 499_900, playing: true, speed: 1 })!;
    expect(later).toBeGreaterThan(499_000);
    const a = clock({ wall: 32, now: 500_000, newest: 499_900, playing: false, speed: 1 });
    const b = clock({ wall: 48, now: 500_000, newest: 499_900, playing: false, speed: 1 });
    expect(a).toBe(b);
  });
});
