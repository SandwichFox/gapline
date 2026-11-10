// What the replay player does, apart from the player itself: the keyboard, the command palette and
// the player's buttons all use these.

import type { Markers } from '@gapline/core';
import { connection } from './connection';
import { playbackNow, useSession } from './store';

export const SPEEDS = [0.5, 1, 2, 4, 8, 16] as const;

/** Lap being driven at time t, from lap start markers. */
export function lapAt(markers: Markers | undefined, t: number): number | undefined {
  let lap: number | undefined;
  for (const l of markers?.laps ?? []) {
    if (l.t <= t) lap = l.lap;
    else break;
  }
  return lap;
}

export function sessionStartOf(markers: Markers | undefined, fallback: number): number {
  return markers?.sessionStatus.find((s) => s.status === 'Started')?.t ?? fallback;
}

export const replayActions = {
  toggle() {
    const { clock } = useSession.getState();
    connection.send({ type: clock.playing ? 'pause' : 'play' });
  },
  seekBy(ms: number) {
    connection.send({ type: 'seek', t: playbackNow() + ms });
  },
  seekLap(delta: number) {
    const { markers } = useSession.getState();
    const now = playbackNow();
    const laps = markers?.laps ?? [];
    const current = lapAt(markers, now);
    if (current === undefined) {
      if (delta > 0 && laps[0]) connection.send({ type: 'seek', t: laps[0].t });
      return;
    }
    const target = laps.find((l) => l.lap === current + delta);
    if (target) connection.send({ type: 'seek', t: target.t });
    else if (delta < 0) connection.send({ type: 'seek', t: laps.find((l) => l.lap === current)?.t ?? now });
  },
  seekToLap(lap: number) {
    const target = useSession.getState().markers?.laps.find((l) => l.lap === lap);
    if (target) connection.send({ type: 'seek', t: target.t });
  },
  speed(delta: number) {
    const { clock } = useSession.getState();
    const i = SPEEDS.indexOf(clock.speed as (typeof SPEEDS)[number]);
    const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 1 : i) + delta))]!;
    connection.send({ type: 'speed', speed: next });
  },
};
