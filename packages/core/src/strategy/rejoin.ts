// Where a car would rejoin if it pitted now.

export interface WheelCar {
  num: string;
  /** Time behind the leader (ms). */
  gapMs: number;
  inPit?: boolean;
  /** Open time penalty, served at the next stop or added at the finish (ms). */
  penaltyMs?: number;
}

export interface Rejoin {
  ghostGapMs: number;
  /** Race position after the stop. */
  position: number;
  /** Car directly ahead after the stop and how far ahead it is (ms). */
  ahead?: { num: string; ms: number };
  /** Car directly behind after the stop and how far behind it is (ms). */
  behind?: { num: string; ms: number };
  /** Cars physically close on track to the rejoin point (any lap), within `trafficMs`. */
  traffic: { num: string; ms: number }[];
}

/** Signed distance on a circular lap from a to b (ms), in (-lap/2, lap/2]. */
export function wrapDelta(a: number, b: number, lapMs: number): number {
  let d = (b - a) % lapMs;
  if (d > lapMs / 2) d -= lapMs;
  if (d <= -lapMs / 2) d += lapMs;
  return d;
}

export function predictRejoin(
  cars: WheelCar[],
  num: string,
  pitLossMs: number,
  lapMs: number,
  trafficMs = 1500,
): Rejoin | undefined {
  const me = cars.find((c) => c.num === num);
  if (!me) return undefined;
  const ghost = me.gapMs + pitLossMs;
  const others = cars.filter((c) => c.num !== num && !c.inPit).sort((a, b) => a.gapMs - b.gapMs);
  const ahead = [...others].reverse().find((c) => c.gapMs <= ghost);
  const behind = others.find((c) => c.gapMs > ghost);
  const traffic = others
    .map((c) => ({ num: c.num, ms: wrapDelta(ghost, c.gapMs, lapMs) }))
    .filter((c) => Math.abs(c.ms) <= trafficMs)
    .sort((a, b) => Math.abs(a.ms) - Math.abs(b.ms));
  return {
    ghostGapMs: ghost,
    position: others.filter((c) => c.gapMs <= ghost).length + 1,
    ahead: ahead ? { num: ahead.num, ms: ghost - ahead.gapMs } : undefined,
    behind: behind ? { num: behind.num, ms: behind.gapMs - ghost } : undefined,
    traffic,
  };
}
