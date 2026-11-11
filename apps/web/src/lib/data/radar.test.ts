import { describe, expect, it } from 'vitest';
import {
  classify,
  clearClutter,
  compass,
  destination,
  distanceBearing,
  fromPixel,
  rainTrend,
  scanRain,
  tileBlock,
  tileUrl,
  toPixel,
} from './radar';

const hex = (h: string) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];

describe('classify', () => {
  it('reads the rain level from the radar colours', () => {
    expect(classify(...(hex('00a3e0') as [number, number, number]), 255)).toBe(1);
    expect(classify(...(hex('ffc500') as [number, number, number]), 255)).toBe(2);
    expect(classify(...(hex('d91b00') as [number, number, number]), 255)).toBe(3);
    expect(classify(...(hex('ff62ff') as [number, number, number]), 255)).toBe(4);
  });

  it('ignores clear and translucent drizzle pixels', () => {
    expect(classify(0, 0, 0, 0)).toBe(0);
    expect(classify(0xce, 0xc0, 0x87, 0x96)).toBe(0);
  });

  it('clears drizzle and clutter from tiles but keeps rain', () => {
    const px = new Uint8ClampedArray([0xce, 0xc0, 0x87, 0x96, 0x00, 0xa3, 0xe0, 0xff]);
    clearClutter(px);
    expect([...px]).toEqual([0xce, 0xc0, 0x87, 0, 0x00, 0xa3, 0xe0, 0xff]);
  });
});

describe('geometry', () => {
  it('turns map pixels back into the same place', () => {
    const [x, y] = toPixel(-23.7, -46.7, 7);
    const [lat, lon] = fromPixel(x, y, 7);
    expect(lat).toBeCloseTo(-23.7, 6);
    expect(lon).toBeCloseTo(-46.7, 6);
  });

  it('measures distance and bearing, and goes a distance on a bearing', () => {
    const [lat, lon] = destination(50, 6, 40, 225);
    const [km, bearing] = distanceBearing(50, 6, lat, lon);
    expect(km).toBeCloseTo(40, 3);
    expect(bearing).toBeCloseTo(225, 1);
    expect(compass(bearing)).toBe('SW');
    expect(compass(350)).toBe('N');
  });

  it('covers the tiles around a point, wrapping round the date line', () => {
    const block = tileBlock(0, 179.9, 7);
    expect(block.tiles).toHaveLength(9);
    expect(block.tiles.map((t) => t.x)).toContain(0);
    expect(tileUrl('https://h', '/v2/radar/a', 7, 1, 2)).toBe('https://h/v2/radar/a/256/7/1/2/2/1_0.png');
  });
});

/** A block of radar pixels with a square of rain `km` east of the circuit. */
function block(lat: number, lon: number, rainKm: number | undefined, color = 'ffaa00', half = 3) {
  const b = tileBlock(lat, lon, 7);
  const px = new Uint8ClampedArray(b.size * b.size * 4);
  if (rainKm !== undefined) {
    const [rlat, rlon] = destination(lat, lon, rainKm, 90);
    const [wx, wy] = toPixel(rlat, rlon, 7);
    const cx = Math.round(wx - b.originX);
    const cy = Math.round(wy - b.originY);
    const [r, g, bl] = hex(color);
    for (let y = cy - half; y <= cy + half; y++)
      for (let x = cx - half; x <= cx + half; x++) px.set([r!, g!, bl!, 255], (y * b.size + x) * 4);
  }
  return { px, b };
}

describe('scanRain', () => {
  it('finds the nearest rain, its distance, direction and level', () => {
    const { px, b } = block(-23.7, -46.7, 40);
    const scan = scanRain(px, b.size, b, -23.7, -46.7);
    expect(scan.at).toBe(0);
    expect(scan.nearest?.intensity).toBe(2);
    expect(scan.nearest!.km).toBeGreaterThan(35);
    expect(scan.nearest!.km).toBeLessThan(40);
    expect(compass(scan.nearest!.bearing)).toBe('E');
  });

  it('says when it rains at the circuit', () => {
    const { px, b } = block(-23.7, -46.7, 0, 'c10000');
    expect(scanRain(px, b.size, b, -23.7, -46.7).at).toBe(3);
  });

  it('skips lone pixels and rain beyond the radius', () => {
    const lone = block(-23.7, -46.7, 30, 'ffaa00', 0);
    expect(scanRain(lone.px, lone.b.size, lone.b, -23.7, -46.7)).toEqual({ at: 0 });
    const far = block(-23.7, -46.7, 200);
    expect(scanRain(far.px, far.b.size, far.b, -23.7, -46.7)).toEqual({ at: 0 });
  });
});

describe('rainTrend', () => {
  const at = (min: number, km?: number) => ({
    t: min * 60_000,
    at: 0 as const,
    ...(km !== undefined ? { nearest: { km, bearing: 200, intensity: 2 as const } } : {}),
  });

  it('estimates when approaching rain arrives', () => {
    const r = rainTrend([at(0, 60), at(20, 50), at(40, 40)]);
    expect(r?.trend).toBe('approaching');
    // 20 km in 40 minutes: 40 km more takes about 80.
    expect(r?.etaMin).toBe(80);
  });

  it('tells rain moving away from rain holding its distance', () => {
    expect(rainTrend([at(0, 30), at(40, 45)])?.trend).toBe('receding');
    expect(rainTrend([at(0, 30), at(40, 32)])?.trend).toBe('steady');
  });

  it('gives no trend for too short a span, dry weather or rain at the circuit', () => {
    expect(rainTrend([at(0, 30), at(10, 20)])?.trend).toBeUndefined();
    expect(rainTrend([at(0), at(40)])).toEqual({ t: 40 * 60_000, at: 0 });
    expect(rainTrend([])).toBeUndefined();
  });
});
