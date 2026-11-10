import { describe, expect, it } from 'vitest';
import { accelerations, compareLaps, compareLapsN, lapTrace, lapWindow, type TracePoint } from './lapcompare';
import { applyEvents, createState } from '../state/state';
import type { CarSample, PosSample } from '../state/telemetry';
import type { FeedEvent } from '../state/types';

const T0 = Date.UTC(2026, 9, 25, 20);

/** Car samples every 250 ms at a speed given by distance, on a 5 km lap; positions on a circle. */
function drive(speedAt: (d: number) => number, lengthM = 5000) {
  const car: CarSample[] = [];
  const pos: PosSample[] = [];
  let t = T0;
  let d = 0;
  while (d < lengthM + 200) {
    const v = speedAt(d);
    car.push([t, 11000, v, 7, 100, 0, 0]);
    const angle = (d / lengthM) * 2 * Math.PI;
    pos.push([t, Math.cos(angle) * 8000, Math.sin(angle) * 8000, 0]);
    t += 250;
    d += (v / 3.6) * 0.25;
  }
  return { car, pos };
}

describe('lap comparison', () => {
  it('integrates distance and finds the running delta', () => {
    // A: 200 km/h throughout (90 s for 5 km). B: 180 km/h for the first half, then 200 km/h.
    const a = drive(() => 200);
    const b = drive((d) => (d < 2500 ? 180 : 200));
    const ta = lapTrace({ start: T0, end: T0 + 90_000 }, a.car, a.pos)!;
    const tb = lapTrace({ start: T0, end: T0 + 95_000 }, b.car, b.pos)!;
    expect(ta.lengthM).toBeGreaterThan(4990);
    expect(ta.lengthM).toBeLessThan(5010);
    expect(ta.durationMs).toBe(90_000);
    expect(ta.points[0]!.x).toBeCloseTo(8000, -1);

    const cmp = compareLaps(ta, tb);
    const at = (d: number) => cmp.points.reduce((p, q) => (Math.abs(q.d - d) < Math.abs(p.d - d) ? q : p));
    // 2.5 km at 180 instead of 200 km/h costs 5 s, all of it in the first half.
    expect(at(2500).deltaMs).toBeGreaterThan(4800);
    expect(at(2500).deltaMs).toBeLessThan(5200);
    expect(Math.abs(at(4900).deltaMs - at(2600).deltaMs)).toBeLessThan(150);
    expect(cmp.points[0]!.deltaMs).toBeCloseTo(0, 0);
    expect(cmp.zonesA[0]!.fromM).toBeLessThan(100);
    expect(cmp.zonesA[0]!.toM).toBeGreaterThan(2400);
    expect(cmp.zonesA[0]!.toM).toBeLessThan(2700);
    expect(cmp.zonesA[0]!.gainMs).toBeGreaterThan(4500);
    expect(cmp.zonesB).toEqual([]);
    expect(cmp.segments.every((s) => s.x !== undefined)).toBe(true);
  });

  it('needs telemetry inside the window', () => {
    const a = drive(() => 200);
    expect(lapTrace({ start: T0 - 10_000, end: T0 - 5000 }, a.car)).toBeUndefined();
  });

  it('places the lap window from the official lap time', () => {
    const td = (s: number, lines: Record<string, unknown>, full = false): FeedEvent => ({
      t: T0 + s * 1000,
      topic: 'TimingData',
      data: { Lines: lines },
      ...(full ? { full } : {}),
    });
    const state = applyEvents(createState(), [
      { t: T0, topic: 'SessionStatus', data: { Status: 'Started' } },
      td(0, { '1': { Line: 1, Position: '1' } }, true),
      td(100.5, { '1': { NumberOfLaps: 1 } }),
      td(191, { '1': { NumberOfLaps: 2, LastLapTime: { Value: '1:30.200' } } }),
    ]);
    expect(lapWindow(state, '1', 2)).toEqual({
      lap: 2,
      start: T0 + 100_800,
      end: T0 + 191_000,
      timeMs: 90_200,
    });
    expect(lapWindow(state, '1', 1)).toEqual({ lap: 1, start: T0, end: T0 + 100_500 });
    expect(lapWindow(state, '1', 3)).toBeUndefined();
  });
});

describe('several laps and g-forces', () => {
  it('compares three laps against the first, like the pairwise comparison', () => {
    const laps = [drive(() => 200), drive((d) => (d < 2500 ? 180 : 200)), drive(() => 190)].map((x) =>
      lapTrace({ start: T0, end: T0 + 100_000 }, x.car, x.pos)!,
    );
    // Same length for all, so the grids agree.
    for (const l of laps) l.lengthM = 5000;
    const multi = compareLapsN(laps);
    const pair = compareLaps(laps[0]!, laps[1]!);
    expect(multi.d).toEqual(pair.points.map((p) => p.d));
    expect(multi.laps[1]!.deltaMs).toEqual(pair.points.map((p) => p.deltaMs));
    expect(multi.laps[0]!.deltaMs.every((x) => x === 0)).toBe(true);
    // 5 km at 190 instead of 200 km/h: about 4.7 s behind at the line.
    expect(multi.laps[2]!.deltaMs.at(-1)! / 1000).toBeCloseTo(4.74, 1);
  });

  const point = (d: number, speed: number, x?: number, y?: number): TracePoint => ({
    t: 0,
    d,
    speed,
    throttle: 100,
    brake: 0,
    gear: 7,
    rpm: 11000,
    drs: 0,
    x,
    y,
  });

  it('finds the lateral g of a circle from speed and curvature', () => {
    // 100 m radius at 36 km/h: v²/r = 1 m/s², about 0.1 g.
    const pts = Array.from({ length: 100 }, (_, i) => {
      const a = (i * 5) / 100;
      return point(i * 5, 36, Math.cos(a) * 1000, Math.sin(a) * 1000);
    });
    const { gLat } = accelerations(pts, 5);
    expect(gLat![50]).toBeCloseTo(1 / 9.81, 2);
  });

  it('finds the longitudinal g of a steady acceleration, and none without positions', () => {
    // 1 g from 10 m/s: v² = 100 + 2·9.81·s.
    const pts = Array.from({ length: 100 }, (_, i) => point(i * 5, Math.sqrt(100 + 2 * 9.81 * i * 5) * 3.6));
    const { gLong, gLat } = accelerations(pts, 5);
    expect(gLong[50]).toBeCloseTo(1, 1);
    expect(gLat).toBeUndefined();
  });
});
