// Gaps measured from timing-point crossings. Comparing the times at which two cars passed the same
// point (same lap, same sector line) gives an exact time gap, also for lapped cars, where the
// feed's GapToLeader only says "1L".

import type { Derived } from '../state/state';
import { parseGap } from '../state/time';
import type { DriverRow } from '../state/selectors';

/** Time (ms) by which `b` follows `a` at the latest timing point both passed; undefined without one. */
export function gapAtCommonPoint(points: Derived['points'], a: string, b: string): number | undefined {
  const pa = points[a];
  const pb = points[b];
  if (!pa || !pb) return undefined;
  let best = -1;
  for (const k of Object.keys(pb)) {
    const key = Number(k);
    if (key > best && pa[key] !== undefined) best = key;
  }
  return best < 0 ? undefined : pb[best]! - pa[best]!;
}

/** The car that has passed the most timing points (ties: earliest to pass). */
export function leaderByPoints(points: Derived['points'], nums: string[]): string | undefined {
  let leader: string | undefined;
  let bestKey = -1;
  let bestT = Infinity;
  for (const num of nums) {
    const p = points[num];
    if (!p) continue;
    for (const k of Object.keys(p)) {
      const key = Number(k);
      const t = p[key]!;
      if (key > bestKey || (key === bestKey && t < bestT)) [leader, bestKey, bestT] = [num, key, t];
    }
  }
  return leader;
}

/**
 * Gap to the leader for every car, in ms. Uses common timing points; falls back to the feed's
 * GapToLeader, and then to the summed intervals down the order.
 */
export function gapsToLeader(rows: DriverRow[], points: Derived['points']): Map<string, number> {
  const out = new Map<string, number>();
  const ordered = rows.filter((r) => !r.retired && r.position !== undefined);
  const leader =
    ordered[0]?.num ??
    leaderByPoints(
      points,
      rows.map((r) => r.num),
    );
  if (!leader) return out;
  let running = 0;
  for (const r of ordered) {
    let gap = r.num === leader ? 0 : gapAtCommonPoint(points, leader, r.num);
    if (gap === undefined) {
      const g = parseGap(r.gapToLeader);
      if (g.kind === 'time') gap = g.ms;
    }
    if (gap === undefined) {
      const iv = parseGap(r.interval);
      gap = iv.kind === 'time' ? running + iv.ms : undefined;
    }
    if (gap !== undefined) {
      out.set(r.num, gap);
      running = gap;
    }
  }
  return out;
}
