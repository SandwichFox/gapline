import { describe, expect, it } from 'vitest';
import type { CarSample, PosSample } from './telemetry';
import { drsZonesFromTelemetry, published2026, resolvePublished, type ZoneCircuit } from './trackzones';

// A round track of 400 points, 5 km round (in tenths of a metre, as the feed), the line at point 0.
const N = 400;
const R = 50_000 / (2 * Math.PI);
const x = Array.from({ length: N }, (_, i) => R * Math.cos((2 * Math.PI * i) / N));
const y = Array.from({ length: N }, (_, i) => R * Math.sin((2 * Math.PI * i) / N));
const pointAt = (f: number) => ({ x: R * Math.cos(2 * Math.PI * f), y: R * Math.sin(2 * Math.PI * f) });
const circuit: ZoneCircuit = {
  x,
  y,
  corners: [0.1, 0.3, 0.55, 0.8].map((f, i) => ({ number: i + 1, trackPosition: pointAt(f) })),
  marshalSectors: [{ length: 0, trackPosition: pointAt(0) }],
};

/** Cars lapping, eligible from the detection point when `eligible`, the flap open in the zone. */
function laps(cars: number, eligible: (car: number, lap: number) => boolean) {
  const car = new Map<string, CarSample[]>();
  const pos = new Map<string, PosSample[]>();
  for (let c = 0; c < cars; c++) {
    const cs: CarSample[] = [];
    const ps: PosSample[] = [];
    for (let lap = 0; lap < 10; lap++)
      for (let k = 0; k < 400; k++) {
        const f = (k + c * 7) / 400;
        const t = (lap * 400 + k) * 250 + c;
        const on = eligible(c, lap);
        const drs = on && f >= 0.2 && f < 0.32 ? 12 : on && f >= 0.15 && f < 0.2 ? 8 : 0;
        cs.push([t, 11000, 300, 7, 100, 0, drs]);
        const p = pointAt(f);
        ps.push([t, p.x, p.y, 0]);
      }
    car.set(String(c + 1), cs);
    pos.set(String(c + 1), ps);
  }
  return { car, pos };
}

describe('drsZonesFromTelemetry', () => {
  it('finds the zone where flaps were open and the point where cars became eligible', () => {
    const { car, pos } = laps(6, (c, lap) => (c + lap) % 2 === 0);
    const z = drsZonesFromTelemetry(car, pos, circuit)!;
    expect(z.kind).toBe('drs');
    expect(z.source).toBe('telemetry');
    expect(z.zones).toHaveLength(1);
    expect(z.zones[0]![0]).toBeCloseTo(0.2, 1);
    expect(z.zones[0]![1]).toBeCloseTo(0.32, 1);
    expect(z.detection).toHaveLength(1);
    expect(z.detection[0]).toBeCloseTo(0.15, 2);
  });

  it('has none where the flaps were never open (the 2026 feed)', () => {
    const { car, pos } = laps(6, () => false);
    expect(drsZonesFromTelemetry(car, pos, circuit)).toBeUndefined();
  });
});

describe('the 2026 table', () => {
  it('is found by circuit key, or by name for the new circuits', () => {
    expect(published2026(9)?.note).toMatch(/United States/);
    expect(published2026(undefined, 'madring')?.note).toMatch(/Madring/);
    expect(published2026(990, 'Demo Circuit')).toBeUndefined();
  });

  it('is placed by the corners: so many metres after one, before the next', () => {
    const z = resolvePublished(
      {
        keys: [],
        straight: [{ from: { corner: '2', m: 60 }, to: { corner: '3', m: -100 } }],
        detection: [{ corner: '1', m: 30 }],
        activation: [{ corner: '9', m: 0 }],
        note: 'test',
      },
      circuit,
    );
    expect(z.kind).toBe('aero2026');
    expect(z.source).toBe('published');
    // 5 km round: 60 m is 1.2 % of the lap, 100 m 2 %.
    expect(z.zones[0]![0]).toBeCloseTo(0.3 + 0.012, 2);
    expect(z.zones[0]![1]).toBeCloseTo(0.55 - 0.02, 2);
    expect(z.detection[0]).toBeCloseTo(0.1 + 0.006, 2);
    // No Turn 9 on this circuit: that point is left out.
    expect(z.activation).toEqual([]);
  });
});
