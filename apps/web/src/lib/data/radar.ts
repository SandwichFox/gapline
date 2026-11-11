// Weather radar maths: RainViewer's tile URLs, reading rain intensity back from the tiles' colours
// (the "Universal Blue" scheme, https://www.rainviewer.com/api/color-schemes.html), and how far and in
// which direction the nearest rain is from the circuit, and whether it is coming closer.

/** Zoom level the free radar tiles go up to; the nearby-rain check reads tiles at it. */
export const RADAR_ZOOM = 7;
/** How far around the circuit the nearby-rain check looks. */
export const NEARBY_KM = 150;
/** Within this distance rain counts as at the circuit. */
export const AT_CIRCUIT_KM = 5;
const TILE = 256;
const EARTH_KM = 6371;

/** 0 dry, 1 light, 2 moderate, 3 heavy, 4 extreme. */
export type Intensity = 0 | 1 | 2 | 3 | 4;
export const LEVELS = ['light', 'moderate', 'heavy', 'extreme'] as const;
export const levelName = (i: Exclude<Intensity, 0>) => LEVELS[i - 1];

/** The legend's swatch for each level, as the radar tiles draw it. */
export const LEVEL_COLORS: Record<Exclude<Intensity, 0>, string> = {
  1: '#0077aa',
  2: '#ffaa00',
  3: '#e62800',
  4: '#ff77ff',
};

/** A radar tile: colour scheme 2 (Universal Blue), smoothed, snow drawn as rain. */
export const tileUrl = (host: string, path: string, z: number | string, x: number | string, y: number | string) =>
  `${host}${path}/${TILE}/${z}/${x}/${y}/2/1_0.png`;

// Reference colours of the scheme, every few dBZ, with the level they belong to. Translucent colours
// below 15 dBZ (drizzle and clutter) are not counted as rain.
const ANCHORS: [number, number, number, Intensity][] = (
  [
    ['88ddee', 1],
    ['00a3e0', 1],
    ['0077aa', 1],
    ['005588', 1],
    ['004768', 1],
    ['ffee00', 2],
    ['ffaa00', 2],
    ['ff8100', 2],
    ['ff4400', 3],
    ['c10000', 3],
    ['5d0000', 3],
    ['ffaaff', 4],
    ['ff77ff', 4],
    ['ff4eff', 4],
    ['ffffff', 4],
  ] as const
).map(([hex, level]) => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
  level,
]);

/** The rain level a radar pixel shows. */
export function classify(r: number, g: number, b: number, a: number): Intensity {
  if (a < 200) return 0;
  let best: Intensity = 0;
  let dist = Infinity;
  for (const [ar, ag, ab, level] of ANCHORS) {
    const d = (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2;
    if (d < dist) {
      dist = d;
      best = level;
    }
  }
  return best;
}

/** Clears the scheme's translucent drizzle and ground clutter from radar pixels, keeping rain. */
export function clearClutter(pixels: Uint8ClampedArray): void {
  for (let o = 3; o < pixels.length; o += 4) if (pixels[o]! < 200) pixels[o] = 0;
}

const worldSize = (z: number) => TILE * 2 ** z;

/** Web Mercator pixel position of a point at a zoom level. */
export function toPixel(lat: number, lon: number, z: number): [number, number] {
  const s = worldSize(z);
  const phi = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * s, ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * s];
}

export function fromPixel(x: number, y: number, z: number): [number, number] {
  const s = worldSize(z);
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / s))) * 180) / Math.PI;
  return [lat, (x / s) * 360 - 180];
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance (km) and initial bearing (degrees from north) from one point to another. */
export function distanceBearing(lat1: number, lon1: number, lat2: number, lon2: number): [number, number] {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dl = rad(lon2 - lon1);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const km = 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return [km, ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360];
}

/** The point a distance away on a bearing. */
export function destination(lat: number, lon: number, km: number, bearing: number): [number, number] {
  const d = km / EARTH_KM;
  const b = rad(bearing);
  const p1 = rad(lat);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = rad(lon) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [(p2 * 180) / Math.PI, (((l2 * 180) / Math.PI + 540) % 360) - 180];
}

export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export const compass = (bearing: number) => COMPASS[Math.round(bearing / 45) % 8]!;

/** The 3×3 block of tiles around a point: their tile numbers and where the block starts, in pixels. */
export function tileBlock(lat: number, lon: number, z = RADAR_ZOOM) {
  const [px, py] = toPixel(lat, lon, z);
  const n = 2 ** z;
  const cx = Math.floor(px / TILE);
  const cy = Math.floor(py / TILE);
  const tiles: { x: number; y: number; dx: number; dy: number }[] = [];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const y = cy + j;
      if (y < 0 || y >= n) continue;
      tiles.push({ x: (((cx + i) % n) + n) % n, y, dx: (i + 1) * TILE, dy: (j + 1) * TILE });
    }
  }
  return { tiles, size: 3 * TILE, originX: (cx - 1) * TILE, originY: (cy - 1) * TILE, z };
}

export interface RainScan {
  /** The heaviest rain within AT_CIRCUIT_KM of the circuit. */
  at: Intensity;
  /** The nearest rain beyond that, within NEARBY_KM. */
  nearest?: { km: number; bearing: number; intensity: Intensity };
}

/**
 * Where the rain is around a point in a block of radar pixels (RGBA, `size`×`size`, starting at world
 * pixel `originX`/`originY` at zoom `z`). Lone pixels (clutter) are skipped.
 */
export function scanRain(
  pixels: Uint8ClampedArray,
  size: number,
  block: { originX: number; originY: number; z: number },
  lat: number,
  lon: number,
  radiusKm = NEARBY_KM,
): RainScan {
  const level = new Uint8Array(size * size);
  for (let i = 0; i < level.length; i++) {
    const o = i * 4;
    level[i] = classify(pixels[o]!, pixels[o + 1]!, pixels[o + 2]!, pixels[o + 3]!);
  }
  let at: Intensity = 0;
  let nearest: RainScan['nearest'];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const l = level[y * size + x]! as Intensity;
      if (!l) continue;
      let wet = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) if ((i || j) && level[(y + j) * size + x + i]) wet++;
      if (wet < 3) continue;
      const [plat, plon] = fromPixel(block.originX + x + 0.5, block.originY + y + 0.5, block.z);
      const [km, bearing] = distanceBearing(lat, lon, plat, plon);
      if (km > radiusKm) continue;
      if (km <= AT_CIRCUIT_KM) {
        if (l > at) at = l;
      } else if (!nearest || km < nearest.km || (km - nearest.km < 1 && l > nearest.intensity)) {
        nearest = { km, bearing, intensity: l };
      }
    }
  }
  return { at, ...(nearest ? { nearest } : {}) };
}

export interface RainNearby extends RainScan {
  /** Frame time (ms). */
  t: number;
  trend?: 'approaching' | 'receding' | 'steady';
  /** Rough minutes until the rain reaches the circuit, when it's approaching. */
  etaMin?: number;
}

/**
 * The latest scan with how the nearest rain's distance has changed over the earlier ones: a rough
 * guide from how the distance moved, not a forecast.
 */
export function rainTrend(scans: (RainScan & { t: number })[]): RainNearby | undefined {
  const sorted = [...scans].sort((a, b) => a.t - b.t);
  const last = sorted.at(-1);
  if (!last) return undefined;
  if (last.at || !last.nearest) return last;
  const first = sorted.find((s) => s.nearest && last.t - s.t >= 15 * 60_000);
  if (!first?.nearest) return last;
  const hours = (last.t - first.t) / 3600_000;
  const change = first.nearest.km - last.nearest.km;
  if (Math.abs(change) < 4) return { ...last, trend: 'steady' };
  if (change < 0) return { ...last, trend: 'receding' };
  const speed = change / hours;
  const eta = (last.nearest.km / speed) * 60;
  return { ...last, trend: 'approaching', ...(eta <= 180 ? { etaMin: Math.max(5, Math.round(eta / 5) * 5) } : {}) };
}
