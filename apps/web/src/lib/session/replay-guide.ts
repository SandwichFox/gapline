// How the replay player finds the good parts: the driver followed, the pace (everything, only the
// highlights, or quiet stretches faster) and the stretches of the session worth watching.

import type { Moment } from '@gapline/core';
import { create } from 'zustand';

export const PACES = ['normal', 'highlights', 'smart'] as const;
export type Pace = (typeof PACES)[number];

export const useReplayGuide = create<{
  /** The driver followed (code): the timeline and the moments are only about them. */
  follow?: string;
  pace: Pace;
  set(patch: Partial<{ follow: string | undefined; pace: Pace }>): void;
}>()((set) => ({
  pace: 'normal',
  set: (patch) => set(patch),
}));

/** Only the moments about the driver followed (all when there is none). */
export function followed(moments: readonly Moment[], follow: string | undefined): Moment[] {
  return follow ? moments.filter((m) => m.cars.includes(follow)) : [...moments];
}

/** What to watch of a moment, from its jump time (ms). */
const HOLD_MS: Partial<Record<Moment['kind'], number>> = { pit: 30_000, fastest: 0, chequered: 30_000 };
const DEFAULT_HOLD_MS = 20_000;
/** A pass is somewhere on its lap: watch until it is known, but no longer than this. */
const PASS_MAX_MS = 110_000;
/** A little after a lap completes: to see it on the tower. */
const AFTER_MS = 4_000;

export interface Window {
  from: number;
  to: number;
}

/** The stretches worth watching, from the moments: overlapping ones become one. */
export function watchWindows(moments: readonly Moment[]): Window[] {
  const raw = moments.map((m) => {
    let to = m.t + (HOLD_MS[m.kind] ?? DEFAULT_HOLD_MS);
    if (m.kind === 'overtake' || m.kind === 'fastest')
      to = Math.min(m.t + PASS_MAX_MS, Math.max(to, (m.knownAt ?? m.t) + AFTER_MS));
    return { from: m.t, to };
  });
  raw.sort((a, b) => a.from - b.from);
  const out: Window[] = [];
  for (const w of raw) {
    const last = out.at(-1);
    if (last && w.from <= last.to) last.to = Math.max(last.to, w.to);
    else out.push({ ...w });
  }
  return out;
}

/** Highlights: where to jump from `now` (none while in a window, or after the last). */
export function highlightJump(windows: readonly Window[], now: number): number | undefined {
  if (windows.some((w) => now >= w.from - 500 && now < w.to)) return undefined;
  const next = windows.find((w) => w.from > now);
  return next?.from;
}

/** Quiet stretches this many times faster than the chosen speed, at most 16×. */
export const QUIET_FACTOR = 4;
/** Slow down this long before a stretch to watch, in real seconds. */
const LEAD_REAL_MS = 6_000;

/** Smart pace: the speed to play at `now`, at the chosen speed `base`. */
export function smartSpeed(windows: readonly Window[], now: number, base: number): number {
  const fast = Math.min(16, base * QUIET_FACTOR);
  if (fast <= base) return base;
  const lead = LEAD_REAL_MS * fast;
  const busy = windows.some((w) => now >= w.from - lead && now < w.to);
  return busy ? base : fast;
}
