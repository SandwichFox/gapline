import { describe, expect, it } from 'vitest';
import { demoCircuit } from '../cli/demo-data';
import { fitCircuit, type LearnedLine } from './align';

/** A lumpy closed outline of about 5 km (1/10 m units), not symmetric in any way. */
function lumpy(points = 600) {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < points; i++) {
    const p = (i / points) * 2 * Math.PI;
    const r = 8000 * (1 + 0.3 * Math.sin(2 * p) + 0.2 * Math.cos(3 * p + 0.4) + 0.1 * Math.sin(5 * p + 1));
    x.push(r * Math.cos(p) + 1500);
    y.push(r * Math.sin(p) * 0.7 - 900);
  }
  return { x, y };
}

/** The point `u` of the way round a closed outline, by distance. */
function along(c: { x: number[]; y: number[] }, u: number): [number, number] {
  const n = c.x.length;
  const seg = c.x.map((x, i) => Math.hypot(c.x[(i + 1) % n]! - x, c.y[(i + 1) % n]! - c.y[i]!));
  const total = seg.reduce((a, b) => a + b, 0);
  let d = (u - Math.floor(u)) * total;
  for (let i = 0; i < n; i++) {
    if (d <= seg[i]!) {
      const f = d / seg[i]!;
      return [c.x[i]! + (c.x[(i + 1) % n]! - c.x[i]!) * f, c.y[i]! + (c.y[(i + 1) % n]! - c.y[i]!) * f];
    }
    d -= seg[i]!;
  }
  return [c.x[0]!, c.y[0]!];
}

/** The game's frame: the circuit turned, scaled, moved and mirrored (game = inverse of this). */
const TRUE = (() => {
  const s = 1.03;
  const th = (37 * Math.PI) / 180;
  // Game → circuit, mirrored: [a b; c d] = s·R(θ)·diag(1, −1).
  const m = [s * Math.cos(th), s * Math.sin(th), s * Math.sin(th), -s * Math.cos(th)] as const;
  const t = [4200, -1300] as const;
  const det = m[0] * m[3] - m[1] * m[2];
  const toGame = (x: number, y: number): [number, number] => {
    const u = x - t[0];
    const v = y - t[1];
    return [(m[3] * u - m[1] * v) / det, (-m[2] * u + m[0] * v) / det];
  };
  return { toGame };
})();

/** What the game's cars would trace: `span` of a lap from its line, every 5 m. */
function drive(
  c: { x: number[]; y: number[] },
  o: { offset: number; dir: 1 | -1; span: number; lengthM: number; stretch?: number; noise?: number },
): LearnedLine {
  const line: LearnedLine = { f: [], x: [], y: [] };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let d = 2.5; d < o.span * o.lengthM; d += 5) {
    const f = d / o.lengthM;
    // The game's lap distance doesn't follow the outline evenly.
    const u = o.offset + o.dir * (f + (o.stretch ?? 0) * Math.sin(2 * Math.PI * f));
    const [cx, cy] = along(c, u);
    const [gx, gy] = TRUE.toGame(cx, cy);
    line.f.push(f);
    line.x.push(gx + rnd() * (o.noise ?? 10));
    line.y.push(gy + rnd() * (o.noise ?? 10));
  }
  return line;
}

const apply = (t: number[], x: number, y: number) => [
  t[0]! * x + t[1]! * y + t[4]!,
  t[2]! * x + t[3]! * y + t[5]!,
];

describe('fitting the real circuit onto the game', () => {
  const c = lumpy();

  it('finds the turn, scale, mirror, start and direction from a third of a lap', () => {
    const line = drive(c, { offset: 0.3, dir: -1, span: 0.35, lengthM: 5000 });
    const fit = fitCircuit(line, c.x, c.y)!;
    expect(fit).toBeDefined();
    expect(fit.reverse).toBe(true);
    expect(Math.abs(fit.offset - 0.3)).toBeLessThan(0.002);
    expect(fit.scale).toBeCloseTo(1.03, 2);
    expect(fit.rms).toBeLessThan(15);
    // Also where no car has been yet: the rest of the lap lands on the outline.
    for (const u of [0.5, 0.7, 0.9]) {
      const [cx, cy] = along(c, u);
      const [gx, gy] = TRUE.toGame(cx, cy);
      const [x, y] = apply(fit.transform, gx, gy);
      expect(Math.hypot(x! - cx, y! - cy)).toBeLessThan(20);
    }
  });

  it('copes with a lap distance that runs ahead and behind the outline', () => {
    const line = drive(c, { offset: 0.62, dir: 1, span: 1, lengthM: 5000, stretch: 0.006, noise: 20 });
    const fit = fitCircuit(line, c.x, c.y)!;
    expect(fit.reverse).toBe(false);
    expect(Math.abs(fit.offset - 0.62)).toBeLessThan(0.003);
    expect(fit.rms).toBeLessThan(25);
  });

  it('needs enough of the lap, and a matching shape', () => {
    expect(fitCircuit(drive(c, { offset: 0, dir: 1, span: 0.2, lengthM: 5000 }), c.x, c.y)).toBeUndefined();
    const oval = demoCircuit();
    const line = drive(c, { offset: 0, dir: 1, span: 0.6, lengthM: 5000 });
    expect(fitCircuit(line, oval.x, oval.y)).toBeUndefined();
  });

  it('gives up on a shape that fits more than one way', () => {
    // The demo oval looks the same turned half way round.
    const oval = demoCircuit();
    const line = drive(oval, { offset: 0.1, dir: 1, span: 0.6, lengthM: 5200 });
    expect(fitCircuit(line, oval.x, oval.y)).toBeUndefined();
  });
});
