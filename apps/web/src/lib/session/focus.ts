import { selectDriverRows, type DriverRow, type F1State } from '@gapline/core';
import { useMemo } from 'react';
import { useSettings } from '../ui/settings';
import { useSession } from './store';
import { useUi } from '../ui/ui';

/** Drivers that detail charts highlight: selected, compared, favourites; else the top three. */
export function focusDrivers(
  rows: DriverRow[],
  selected?: string,
  compare?: string,
  favorites: string[] = [],
): DriverRow[] {
  const nums = new Set<string>();
  if (selected) nums.add(selected);
  if (compare) nums.add(compare);
  for (const r of rows) if (favorites.includes(r.tla)) nums.add(r.num);
  if (nums.size === 0) for (const r of rows.slice(0, 3)) nums.add(r.num);
  return rows.filter((r) => nums.has(r.num));
}

export function useFocusDrivers(): { rows: DriverRow[]; focus: DriverRow[]; state: F1State } {
  const state = useSession((s) => s.state);
  const selected = useUi((s) => s.selected);
  const compare = useUi((s) => s.compare);
  const favorites = useSettings((s) => s.favorites);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const focus = useMemo(
    () => focusDrivers(rows, selected, compare, favorites),
    [rows, selected, compare, favorites],
  );
  return { rows, focus, state };
}

/** Teammates share a colour; the second driver of a team gets a dashed line. */
/**
 * Whether two team colours look alike on a chart: team-mates, and teams with similar liveries
 * (Ferrari and Audi, Haas and Cadillac in 2026). Uses the "redmean" approximation of perceived
 * colour distance.
 */
export function similarColor(a: string, b: string): boolean {
  const rgb = (c: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(c);
    if (!m) return undefined;
    const n = parseInt(m[1]!, 16);
    return [n >> 16, (n >> 8) & 255, n & 255] as const;
  };
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return a === b;
  const r = (x[0] + y[0]) / 2;
  const [dr, dg, db] = [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  return Math.sqrt((2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db) < 100;
}

/** Of lines drawn in this order, those whose colour looks like an earlier one's; they are drawn dashed. */
export function dashedAmong(lines: { id: string; color: string }[]): Set<string> {
  const dashed = new Set<string>();
  lines.forEach((l, i) => {
    if (lines.slice(0, i).some((p) => similarColor(p.color, l.color))) dashed.add(l.id);
  });
  return dashed;
}

/** Drivers drawn dashed in charts of the whole field: the later number of any look-alike pair. */
export function dashedSet(rows: DriverRow[]): Set<string> {
  return dashedAmong(
    [...rows].sort((a, b) => Number(a.num) - Number(b.num)).map((r) => ({ id: r.num, color: r.color })),
  );
}
