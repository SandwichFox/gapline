// Which of the widgets on one spot shows. Taking turns, each with something to show gets its time
// in order. Automatically, each says how much it matters right now (its root's data-urgency) and
// the most urgent shows: an event (the result, a lap just done) at once, the rest once the one
// showing has had its moment; those as urgent as each other take turns. Some widgets go with any
// other and keep their place beside the one showing.

import type { Widget } from './params';

/**
 * Widgets that keep their place on a shared spot, stacked with whichever of the others shows:
 * the session bar, which frames it, and the messages and the pit stops, small and coming and going.
 */
export const COMPANIONS: readonly Widget[] = ['session', 'messages', 'pits'];

/**
 * A shared spot's widgets in their order, those that take turns gathered into one place where the
 * first of them is; a lone one stays itself.
 */
export function spotParts(widgets: readonly Widget[]): (Widget | Widget[])[] {
  const turns = widgets.filter((w) => !COMPANIONS.includes(w));
  return widgets.flatMap((w) =>
    COMPANIONS.includes(w) ? [w] : w === turns[0] ? [turns.length > 1 ? turns : w] : [],
  );
}

/** How much a widget matters right now, from nothing to show to the session's result. */
export const URGENCY = {
  /** Always something to show: the tower, the map, the championship. */
  background: 10,
  /** Something going on, not pressing: a pair asked for. */
  normal: 30,
  /** Worth watching: a close fight, a timed lap under way. */
  active: 50,
  /** The start: the grid, then who moved on the first lap. */
  start: 70,
  /** Happening now: a lap just done. */
  event: 80,
  /** The session's result. */
  final: 95,
} as const;

/** Automatically, how long a widget stays at least before one no more urgent takes over (ms). */
export const DWELL_MS = 6_000;
/** How much more urgent a widget must be to take over at once. */
export const PREEMPT = 25;

/**
 * The widget to show next. `urgency` per widget (0: nothing to show), the one showing and for how
 * long; those as urgent as the one showing take turns every `rotateMs`. Taking turns plainly is
 * the same with every widget with something to show as urgent as the rest, and no dwell.
 */
export function nextTurn(
  urgency: readonly number[],
  current: number,
  shownMs: number,
  rotateMs: number,
  dwellMs = DWELL_MS,
): number {
  const top = Math.max(0, ...urgency);
  if (top === 0) return current;
  const cur = urgency[current] ?? 0;
  // The first after the one showing (round the list) that is this urgent.
  const after = (u: number, self = false) => {
    for (let k = self ? 0 : 1; k <= urgency.length; k++) {
      const i = (current + k) % urgency.length;
      if (urgency[i] === u && (self || i !== current)) return i;
    }
    return current;
  };
  if (cur === 0 || top - cur >= PREEMPT) return after(top, cur !== 0);
  if (shownMs < dwellMs) return current;
  if (top > cur) return after(top);
  return shownMs >= rotateMs ? after(cur) : current;
}
