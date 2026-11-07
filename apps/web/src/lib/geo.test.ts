import { describe, expect, it } from 'vitest';
import { bearingFor, geoProjector, type CircuitGeo } from './geo';

/** Feed coordinates turned by `turn` (radians, anticlockwise) to metres, at Sakhir. */
const geo = (turn: number): CircuitGeo => ({
  origin: [50.51, 26.03],
  transform: [Math.cos(turn) / 10, -Math.sin(turn) / 10, 100, Math.sin(turn) / 10, Math.cos(turn) / 10, -50],
  rms: 1,
  source: 'bh-2002',
});

describe('3D map geometry', () => {
  it('places feed coordinates in degrees', () => {
    const at = geoProjector(geo(0));
    const [lon, lat] = at(-1000, 500);
    expect(lon).toBeCloseTo(50.51, 6);
    expect(lat).toBeCloseTo(26.03, 6);
    // 1 km north is about 0.009°.
    expect(at(-1000, 10_500)[1] - lat).toBeCloseTo(0.008993, 5);
  });

  it('keeps the 2D map’s orientation', () => {
    // Feed y up is north and the 2D map isn't turned: north up.
    expect(bearingFor(geo(0), 0)).toBeCloseTo(0, 6);
    // The feed is turned 90° anticlockwise against the compass: its up points west.
    expect(bearingFor(geo(Math.PI / 2), 0)).toBeCloseTo(-90, 6);
    // The 2D map turns the outline 90° clockwise: its up is the feed's −x, i.e. west.
    expect(bearingFor(geo(0), 90)).toBeCloseTo(-90, 6);
  });
});
