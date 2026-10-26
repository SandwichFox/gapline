// Where the feed's mini-sectors lie on a circuit outline. The timing feed numbers mini-sectors per
// sector but says nothing about where they are; MultiViewer's outlines start at the line, run in
// the driving direction and list the outline index each mini-sector ends at. Their count can
// differ by one or two from the feed's (the 2026 United States GP had 22 in the feed and 21 in
// the outline data), so they are then spread proportionally; without them, every mini-sector
// gets the same length.

export interface MiniSectorLayout {
  /** Outline index range [from, to] of each mini-sector, in lap order. */
  ranges: [number, number][];
  /** exact: the outline data's own boundaries; resampled: those spread over the feed's count; even: equal lengths. */
  kind: 'exact' | 'resampled' | 'even';
}

/** Distance along the outline at each point, from the first. */
export function cumulativeDistance(x: readonly number[], y: readonly number[]): number[] {
  const out = [0];
  for (let i = 1; i < x.length; i++) out.push(out[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!));
  return out;
}

/** Index of the outline point closest to distance d. */
function indexAt(cum: readonly number[], d: number): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid]! < d) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && d - cum[lo - 1]! < cum[lo]! - d ? lo - 1 : lo;
}

/**
 * Outline ranges for `count` mini-sectors. `boundaries` are the outline indexes each mini-sector
 * ends at, as MultiViewer gives them.
 */
export function miniSectorLayout(
  cum: readonly number[],
  count: number,
  boundaries?: readonly number[],
): MiniSectorLayout | undefined {
  const last = cum.length - 1;
  if (count <= 0 || last < count) return undefined;
  const total = cum[last]!;
  const valid =
    boundaries?.length &&
    boundaries.every((b, i) => b > 0 && b <= last && (i === 0 || b > boundaries[i - 1]!));
  let ends: number[];
  let kind: MiniSectorLayout['kind'];
  if (valid && boundaries.length === count) {
    ends = [...boundaries];
    kind = 'exact';
  } else if (valid && Math.abs(boundaries.length - count) <= 3) {
    // Spread the known boundaries over the feed's count: boundary j sits at fraction j/count
    // of the way through the outline data's own mini-sectors.
    const known = [0, ...boundaries.map((b) => cum[b]!)];
    if (boundaries[boundaries.length - 1]! < last) known.push(total);
    const m = known.length - 1;
    ends = Array.from({ length: count }, (_, j) => {
      const p = ((j + 1) * m) / count;
      const k = Math.min(m - 1, Math.floor(p));
      return indexAt(cum, known[k]! + (p - k) * (known[k + 1]! - known[k]!));
    });
    kind = 'resampled';
  } else {
    ends = Array.from({ length: count }, (_, j) => indexAt(cum, (total * (j + 1)) / count));
    kind = 'even';
  }
  ends[count - 1] = last;
  return { ranges: ends.map((end, j) => [j === 0 ? 0 : ends[j - 1]!, end]), kind };
}
