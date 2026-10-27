// Fits a real circuit's outline onto the game's coordinates. F1 25's circuits are scans of the real
// ones, so the game's track and the real outline differ by a rotation, a scale, an offset and maybe
// a mirror, and the game's lap may start elsewhere or run the other way (reverse layouts). The
// cars' line, learned per lap distance, is enough to find all of that from part of a lap.

/** The learned line: fractions of the lap and the positions there (feed units, 1/10 m). */
export interface LearnedLine {
  f: number[];
  x: number[];
  y: number[];
}

export interface Alignment {
  /** Game positions to the circuit's: x' = a·x + b·y + e, y' = c·x + d·y + f. */
  transform: [number, number, number, number, number, number];
  /** Where the game's line is on the outline, as a fraction of its length. */
  offset: number;
  reverse: boolean;
  /** Distance between the fitted line and the outline (circuit units). */
  rms: number;
  scale: number;
}

/** The share of the lap the line must cover before a fit is trusted. */
export const MIN_SPAN = 0.3;
const SAMPLES = 2000;
const STEPS = 400;
/** Fits within this factor of the best at another start or direction make the fit ambiguous. */
const AMBIGUOUS = 1.3;

interface Similarity {
  m: [number, number, number, number];
  t: [number, number];
  scale: number;
  /** Sum of squared residuals. */
  ss: number;
}

/** Least-squares rotation (or mirror), scale and offset taking p onto q. */
function similarity(px: Float64Array, py: Float64Array, qx: Float64Array, qy: Float64Array): Similarity {
  const n = px.length;
  let mpx = 0;
  let mpy = 0;
  let mqx = 0;
  let mqy = 0;
  for (let i = 0; i < n; i++) {
    mpx += px[i]!;
    mpy += py[i]!;
    mqx += qx[i]!;
    mqy += qy[i]!;
  }
  mpx /= n;
  mpy /= n;
  mqx /= n;
  mqy /= n;
  let pp = 0;
  let qq = 0;
  // Proper rotation: a = Σ p·q, b = Σ p×q. Mirrored: the same with p's y flipped.
  let a1 = 0;
  let b1 = 0;
  let a2 = 0;
  let b2 = 0;
  for (let i = 0; i < n; i++) {
    const x = px[i]! - mpx;
    const y = py[i]! - mpy;
    const u = qx[i]! - mqx;
    const v = qy[i]! - mqy;
    pp += x * x + y * y;
    qq += u * u + v * v;
    a1 += x * u + y * v;
    b1 += x * v - y * u;
    a2 += x * u - y * v;
    b2 += x * v + y * u;
  }
  const mirror = a2 * a2 + b2 * b2 > a1 * a1 + b1 * b1;
  const [a, b] = mirror ? [a2, b2] : [a1, b1];
  const r = Math.hypot(a, b);
  const scale = pp > 0 ? r / pp : 0;
  const cos = r > 0 ? a / r : 1;
  const sin = r > 0 ? b / r : 0;
  const m: Similarity['m'] = mirror
    ? [scale * cos, scale * sin, scale * sin, -scale * cos]
    : [scale * cos, -scale * sin, scale * sin, scale * cos];
  const t: Similarity['t'] = [mqx - (m[0] * mpx + m[1] * mpy), mqy - (m[2] * mpx + m[3] * mpy)];
  return { m, t, scale, ss: Math.max(0, qq - (pp > 0 ? (r * r) / pp : 0)) };
}

/** The closed outline resampled at even distances. */
function resample(cx: readonly number[], cy: readonly number[]) {
  const n = cx.length;
  const cum = [0];
  for (let i = 1; i <= n; i++)
    cum.push(cum[i - 1]! + Math.hypot(cx[i % n]! - cx[i - 1]!, cy[i % n]! - cy[i - 1]!));
  const total = cum[n]!;
  const sx = new Float64Array(SAMPLES);
  const sy = new Float64Array(SAMPLES);
  let k = 0;
  for (let s = 0; s < SAMPLES; s++) {
    const d = (s / SAMPLES) * total;
    while (k < n - 1 && cum[k + 1]! < d) k++;
    const seg = cum[k + 1]! - cum[k]! || 1;
    const f = (d - cum[k]!) / seg;
    sx[s] = cx[k]! + (cx[(k + 1) % n]! - cx[k]!) * f;
    sy[s] = cy[k]! + (cy[(k + 1) % n]! - cy[k]!) * f;
  }
  return { sx, sy, total };
}

const wrap = (u: number) => u - Math.floor(u);
const index = (u: number) => Math.min(SAMPLES - 1, Math.floor(wrap(u) * SAMPLES));
/** Distance between two fractions round the lap. */
const apart = (u: number, v: number) => Math.min(wrap(u - v), wrap(v - u));

/**
 * Fits `circuit` (x/y in its own units) onto the game's learned line. Undefined when the line covers
 * too little of the lap, doesn't match the circuit, or matches it in more than one way.
 */
export function fitCircuit(
  line: LearnedLine,
  cx: readonly number[],
  cy: readonly number[],
): Alignment | undefined {
  const n = line.f.length;
  if (n < 20 || cx.length < 20) return undefined;
  // Coverage, in hundredths of the lap.
  if (new Set(line.f.map((f) => Math.floor(wrap(f) * 100))).size < MIN_SPAN * 100) return undefined;

  const { sx, sy } = resample(cx, cy);
  const px = Float64Array.from(line.x);
  const py = Float64Array.from(line.y);
  const qx = new Float64Array(n);
  const qy = new Float64Array(n);
  const pair = (offset: number, dir: number) => {
    for (let i = 0; i < n; i++) {
      const s = index(offset + dir * line.f[i]!);
      qx[i] = sx[s]!;
      qy[i] = sy[s]!;
    }
    return similarity(px, py, qx, qy);
  };

  // Every start and both directions, pairing points by lap fraction.
  const tried: { offset: number; dir: number; ss: number }[] = [];
  for (const dir of [1, -1])
    for (let k = 0; k < STEPS; k++) tried.push({ offset: k / STEPS, dir, ss: pair(k / STEPS, dir).ss });
  tried.sort((a, b) => a.ss - b.ss);
  const best = tried[0]!;
  const rival = tried.find((c) => c.dir !== best.dir || apart(c.offset, best.offset) > 0.05);
  if (rival && rival.ss < best.ss * AMBIGUOUS ** 2) return undefined;

  let offset = best.offset;
  let fit = pair(offset, best.dir);
  for (let k = -10; k <= 10; k++) {
    const o = best.offset + k / (STEPS * 10);
    const f = pair(o, best.dir);
    if (f.ss < fit.ss) [offset, fit] = [o, f];
  }

  // The game's lap distance follows its racing line, not quite the outline: pair each point with
  // the nearest outline point near where the fraction puts it, and fit again.
  const window = Math.ceil(SAMPLES * 0.04);
  const near = new Int32Array(n);
  for (let iter = 0; iter < 8; iter++) {
    const [a, b, c, d] = fit.m;
    for (let i = 0; i < n; i++) {
      const x = a * px[i]! + b * py[i]! + fit.t[0];
      const y = c * px[i]! + d * py[i]! + fit.t[1];
      const centre = index(offset + best.dir * line.f[i]!);
      let bestS = centre;
      let bestD = Infinity;
      for (let k = -window; k <= window; k++) {
        const s = (centre + k + SAMPLES) % SAMPLES;
        const dd = (sx[s]! - x) ** 2 + (sy[s]! - y) ** 2;
        if (dd < bestD) [bestS, bestD] = [s, dd];
      }
      near[i] = bestS;
      qx[i] = sx[bestS]!;
      qy[i] = sy[bestS]!;
    }
    fit = similarity(px, py, qx, qy);
  }

  const rms = Math.sqrt(fit.ss / n);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < cx.length; i++) {
    minX = Math.min(minX, cx[i]!);
    maxX = Math.max(maxX, cx[i]!);
    minY = Math.min(minY, cy[i]!);
    maxY = Math.max(maxY, cy[i]!);
  }
  const size = Math.max(maxX - minX, maxY - minY);
  if (fit.scale < 0.85 || fit.scale > 1.15 || rms > size * 0.015) return undefined;

  // The line: where the points nearest the start of the lap landed, less their way into it.
  const first = [...line.f.keys()].sort((i, j) => wrap(line.f[i]!) - wrap(line.f[j]!)).slice(0, 10);
  let sin = 0;
  let cos = 0;
  for (const i of first) {
    const o = wrap(near[i]! / SAMPLES - best.dir * line.f[i]!) * 2 * Math.PI;
    sin += Math.sin(o);
    cos += Math.cos(o);
  }
  offset = wrap(Math.atan2(sin, cos) / (2 * Math.PI));

  return {
    transform: [fit.m[0], fit.m[1], fit.m[2], fit.m[3], fit.t[0], fit.t[1]],
    offset,
    reverse: best.dir < 0,
    rms,
    scale: fit.scale,
  };
}
