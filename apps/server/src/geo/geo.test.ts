import { describe, expect, it } from 'vitest';
import data from './circuits.json' with { type: 'json' };
import { circuitGeo, findGeoCircuit, fitGeo, toLonLat, toMetres, type GeoCircuit } from './geo';

const CIRCUITS = data as GeoCircuit[];
const sakhir = CIRCUITS.find((c) => c.id === 'bh-2002')!;

/**
 * A MultiViewer-like outline of `geo`: its centreline in 1/10 m, turned, moved and sampled more
 * densely, starting elsewhere on the lap. Returns it with the true feed → metres map.
 */
function feedOutline(geo: GeoCircuit, turn = 1.1, shift: [number, number] = [-3500, 8200], start = 0.37) {
  const line = geo.line.slice(0, -1);
  const origin: [number, number] = [
    line.reduce((s, p) => s + p[0], 0) / line.length,
    line.reduce((s, p) => s + p[1], 0) / line.length,
  ];
  const m = line.map((p) => toMetres(origin, p));
  // Densify: four points per segment.
  const dense: [number, number][] = [];
  for (let i = 0; i < m.length; i++) {
    const a = m[i]!;
    const b = m[(i + 1) % m.length]!;
    for (let k = 0; k < 4; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / 4, a[1] + ((b[1] - a[1]) * k) / 4]);
  }
  const from = Math.floor(start * dense.length);
  const ordered = [...dense.slice(from), ...dense.slice(0, from)];
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // Metres → feed: rotate by −turn, ×10, then shift.
  const toFeed = ([e, n]: [number, number]): [number, number] => [
    (e * cos + n * sin) * 10 + shift[0],
    (-e * sin + n * cos) * 10 + shift[1],
  ];
  const feed = ordered.map(toFeed);
  // Feed → metres: the inverse.
  const toGeo = (x: number, y: number): [number, number] => {
    const u = (x - shift[0]) / 10;
    const v = (y - shift[1]) / 10;
    return toLonLat(origin, [u * cos - v * sin, u * sin + v * cos]);
  };
  return { x: feed.map((p) => p[0]), y: feed.map((p) => p[1]), toGeo };
}

const place = (fit: NonNullable<ReturnType<typeof fitGeo>>, x: number, y: number) => {
  const [a, b, c, d, e, f] = fit.transform;
  return toLonLat(fit.origin, [a * x + b * y + c, d * x + e * y + f]);
};

describe('circuit locations', () => {
  it('finds circuits by key, else by name or place', () => {
    expect(findGeoCircuit(63, 'whatever')?.id).toBe('bh-2002');
    expect(findGeoCircuit(9999, 'Madring')?.id).toBe('es-2026');
    expect(findGeoCircuit(9999, 'Nürburgring')?.id).toBe('de-1927');
    expect(findGeoCircuit(9999, 'Nowhere')).toBeUndefined();
    expect(findGeoCircuit(9999, undefined)).toBeUndefined();
  });

  it('every circuit with a key has a usable centreline', () => {
    const keyed = CIRCUITS.filter((c) => c.key);
    expect(keyed.length).toBeGreaterThan(20);
    expect(new Set(keyed.map((c) => c.key)).size).toBe(keyed.length);
    for (const c of keyed) expect(c.line.length).toBeGreaterThan(50);
  });

  it('degrees and metres convert both ways', () => {
    const origin: [number, number] = [50.51, 26.03];
    const back = toLonLat(origin, toMetres(origin, [50.52, 26.04]));
    expect(back[0]).toBeCloseTo(50.52, 9);
    expect(back[1]).toBeCloseTo(26.04, 9);
    // 0.01° of latitude is about 1.1 km.
    expect(toMetres(origin, [50.51, 26.04])[1]).toBeCloseTo(1112, 0);
  });

  it('places feed coordinates on the map within a few metres', () => {
    const outline = feedOutline(sakhir);
    const fit = fitGeo(outline, sakhir)!;
    expect(fit).toBeDefined();
    expect(fit.source).toBe('bh-2002');
    expect(fit.rms).toBeLessThan(2);
    for (const i of [0, 50, 200, 333]) {
      const [lon, lat] = place(fit, outline.x[i]!, outline.y[i]!);
      const truth = outline.toGeo(outline.x[i]!, outline.y[i]!);
      const [de, dn] = toMetres(truth, [lon, lat]);
      expect(Math.hypot(de, dn)).toBeLessThan(5);
    }
  });

  it("doesn't place an outline of another circuit", () => {
    const monza = CIRCUITS.find((c) => c.id === 'it-1922')!;
    expect(fitGeo(feedOutline(monza), sakhir)).toBeUndefined();
  });

  it('remembers fits and has none for unknown circuits', () => {
    const outline = feedOutline(sakhir);
    const circuit = { circuitKey: 63, circuitName: 'Sakhir', ...outline };
    const a = circuitGeo(circuit);
    expect(a).toBeDefined();
    expect(circuitGeo(circuit)).toBe(a);
    expect(
      circuitGeo({ circuitKey: 99999, circuitName: 'Demo Ring', x: outline.x, y: outline.y }),
    ).toBeUndefined();
  });
});
