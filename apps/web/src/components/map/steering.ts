// How far a car's front wheels are turned, worked out from its line: three points along it a moment
// apart give the curve it drives, and a car of the given wheelbase follows a curve of radius R with
// its front wheels turned by atan(wheelbase / R) (the bicycle model).

/** A point in metres: east, north. */
export type Metres = [number, number];

/** The most the front wheels turn either way (radians), about an F1 car's lock. */
const LOCK = 0.38;

/**
 * The front wheels' angle (radians, left positive) for a car passing through `a`, `b` and `c` in
 * turn, or undefined when it hardly moves (the curve is then guesswork).
 */
export function steerAngle(a: Metres, b: Metres, c: Metres, wheelbase = 3.4): number | undefined {
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
  if (ab < 0.5 || bc < 0.5) return undefined;
  // Curvature through three points: twice the triangle's signed area over the product of its sides.
  const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const curvature = (2 * cross) / (ab * bc * ac);
  return Math.max(-LOCK, Math.min(LOCK, Math.atan(wheelbase * curvature)));
}
