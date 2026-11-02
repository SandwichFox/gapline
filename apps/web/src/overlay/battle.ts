// Which fight the battle widget shows: two cars asked for, one car's closest fight, or by itself
// the highest-placed fight within a second (the player's and the favourites' first).

import { closingRate, DRS_MS, parseGap, type DriverRow, type LapRecord } from '@gapline/core';

/** How close a car's nearest rival must be for its fight to show when one car is asked for. */
export const WATCH_MS = 3000;

export interface BattleView {
  ahead: DriverRow;
  behind: DriverRow;
  /** The gap between them: a time, or whole laps when one is lapped. */
  gap: { ms: number } | { laps: number } | undefined;
  /** How fast the gap shrinks (ms/lap; negative: it grows), over the last laps both raced. */
  closingMsPerLap?: number;
}

/** A car's gap to the leader (ms), or the laps it is down; the leader's is nothing. */
function toLeader(r: DriverRow): { ms: number } | { laps: number } | undefined {
  if (r.position === 1) return { ms: 0 };
  const g = parseGap(r.gapToLeader);
  return g.kind === 'time' ? { ms: g.ms } : g.kind === 'laps' ? { laps: g.laps } : undefined;
}

/** The gap between two cars in race order: the interval when they are next to each other. */
function gapBetween(ahead: DriverRow, behind: DriverRow): BattleView['gap'] {
  if (behind.position === (ahead.position ?? 0) + 1) {
    const g = parseGap(behind.interval);
    if (g.kind === 'time') return { ms: g.ms };
    if (g.kind === 'laps') return { laps: g.laps };
  }
  const a = toLeader(ahead);
  const b = toLeader(behind);
  if (!a || !b) return undefined;
  if ('laps' in a || 'laps' in b) {
    const laps = ('laps' in b ? b.laps : 0) - ('laps' in a ? a.laps : 0);
    return laps > 0 ? { laps } : undefined;
  }
  return { ms: b.ms - a.ms };
}

const ms = (gap: BattleView['gap']) => (gap && 'ms' in gap ? gap.ms : Infinity);

export function pickBattle(
  rows: DriverRow[],
  laps: Record<string, LapRecord[]>,
  o: { pair: readonly string[]; favorites: readonly string[] },
): BattleView | undefined {
  // Cars racing, in race order: none in the pits or out.
  const racing = rows
    .filter((r) => !r.retired && !r.stopped && !r.inPit && r.position !== undefined)
    .sort((a, b) => a.position! - b.position!);
  const view = (ahead: DriverRow, behind: DriverRow): BattleView => ({
    ahead,
    behind,
    gap: gapBetween(ahead, behind),
    closingMsPerLap: closingRate(laps[ahead.num], laps[behind.num]),
  });

  if (o.pair.length >= 2) {
    const two = racing.filter((r) => o.pair.includes(r.tla));
    return two.length === 2 ? view(two[0]!, two[1]!) : undefined;
  }
  if (o.pair.length === 1) {
    const i = racing.findIndex((r) => r.tla === o.pair[0]);
    if (i < 0) return undefined;
    const fights = [
      i > 0 ? view(racing[i - 1]!, racing[i]!) : undefined,
      i + 1 < racing.length ? view(racing[i]!, racing[i + 1]!) : undefined,
    ].filter((f): f is BattleView => f !== undefined && ms(f.gap) <= WATCH_MS);
    return fights.sort((a, b) => ms(a.gap) - ms(b.gap))[0];
  }
  // By itself: fights within a second, the player's and the favourites' first, then the highest placed.
  const mine = (r: DriverRow) => r.player || o.favorites.includes(r.tla);
  const close = racing
    .slice(1)
    .map((r, i) => view(racing[i]!, r))
    .filter((f) => ms(f.gap) <= DRS_MS);
  return close.find((f) => mine(f.ahead) || mine(f.behind)) ?? close[0];
}
