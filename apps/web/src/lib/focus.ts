import { selectDriverRows, type DriverRow, type F1State } from '@f1dash/core';
import { useMemo } from 'react';
import { useSettings } from './settings';
import { useSession } from './store';
import { useUi } from './ui';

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
export function dashedSet(rows: DriverRow[]): Set<string> {
  const seen = new Set<string>();
  const dashed = new Set<string>();
  for (const r of [...rows].sort((a, b) => Number(a.num) - Number(b.num))) {
    if (seen.has(r.color)) dashed.add(r.num);
    seen.add(r.color);
  }
  return dashed;
}
