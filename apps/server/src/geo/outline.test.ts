import { describe, expect, it } from 'vitest';
import data from './circuits.json' with { type: 'json' };
import type { GeoCircuit } from './geo';
import { CIRCUIT_TIME_ZONES, circuitOutline, circuitPath, geoCircuitAt } from './outline';

const circuits = data as GeoCircuit[];

describe('the calendar circuit lookup', () => {
  it("finds the circuit at Jolpica's point for each weekend of 2026", () => {
    // Jolpica's locations for the 2026 calendar.
    const at: [string, number, number][] = [
      ['au-1953', -37.8497, 144.968],
      ['ca-1978', 45.5, -73.5228],
      ['mc-1929', 43.7347, 7.42056],
      ['es-2026', 40.46528, -3.61528],
      ['my-1999', 2.76083, 101.738],
      ['br-1940', -23.7036, -46.6997],
      ['us-2023', 36.1147, -115.173],
      ['ae-2009', 24.4672, 54.6031],
    ];
    for (const [id, lat, lon] of at) expect(geoCircuitAt(lat, lon)?.id).toBe(id);
  });

  it('finds nothing far from any circuit or without a location', () => {
    expect(geoCircuitAt(0, 0)).toBeUndefined();
    expect(geoCircuitAt(undefined, 10)).toBeUndefined();
  });

  it('knows the time zone of every circuit', () => {
    for (const c of circuits) {
      const zone = CIRCUIT_TIME_ZONES[c.id];
      expect(zone, c.id).toBeDefined();
      expect(() => new Intl.DateTimeFormat('en', { timeZone: zone })).not.toThrow();
    }
  });

  it('fits the outline in a 100 × 100 box, filling it one way', () => {
    const outline = circuitOutline(circuits.find((c) => c.id === 'br-1940')!);
    const xs = outline.map((p) => p[0]);
    const ys = outline.map((p) => p[1]);
    expect(Math.min(...xs, ...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs, ...ys)).toBeLessThanOrEqual(100);
    expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(
      100,
      0,
    );
  });

  it('gives the centreline in longitude and latitude, rounded to about a metre', () => {
    const c = circuits.find((x) => x.id === 'br-1940')!;
    const path = circuitPath(c);
    expect(path).toHaveLength(c.line.length);
    expect(path[0]![0]).toBeCloseTo(c.line[0]![0], 4);
    expect(String(path[0]![1]).split('.')[1]!.length).toBeLessThanOrEqual(5);
  });
});
