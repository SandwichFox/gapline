import { describe, expect, it } from 'vitest';
import { bearingFor, geoProjector, lightAt, sunAt, type CircuitGeo } from './geo';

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

describe('the light at the circuit', () => {
  const sakhir: [number, number] = [50.51, 26.03];
  const monaco: [number, number] = [7.42, 43.73];

  it('puts the sun where it is', () => {
    // Sakhir, 2 March 2024, local noon (UTC+3): the sun about 57° up.
    const noon = sunAt(Date.UTC(2024, 2, 2, 9, 40), sakhir);
    expect(noon.elevation).toBeGreaterThan(54);
    expect(noon.elevation).toBeLessThan(60);
  });

  it('names the time of day', () => {
    // The Bahrain race starts at 18:00 local (15:00 UTC), just after sunset; by 20:00 it is night.
    expect(lightAt(Date.UTC(2024, 2, 2, 12, 0), sakhir)).toBe('day');
    expect(lightAt(Date.UTC(2024, 2, 2, 15, 0), sakhir)).toBe('dusk');
    expect(lightAt(Date.UTC(2024, 2, 2, 17, 0), sakhir)).toBe('night');
    // Sunrise in Monaco in late May is around 04:00 UTC.
    expect(lightAt(Date.UTC(2024, 4, 26, 4, 0), monaco)).toBe('dawn');
  });
});
