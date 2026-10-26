// Read models for the timing tower's views beyond the lap view.

import { asList } from './merge';
import { lastStint, selectStints } from './selectors';
import type { F1State } from './state';
import { parseLapTime } from './time';

export interface TyreInfo {
  compound?: string;
  isNew?: boolean;
  /** Laps on this set of tyres, including any before this stint. */
  age?: number;
  /** 1-based number of the current stint. */
  stint: number;
  /** Laps driven in this stint and the lap it started on. */
  stintLaps: number;
  stintStartLap?: number;
  /** Fastest lap of the stint, without in- and out-laps. */
  bestStintLapMs?: number;
  bestStintLap?: number;
  pitStops: number;
  /** Lap of the latest pit stop (the in-lap). */
  lastPitLap?: number;
}

/** The current tyres and stint of every driver. */
export function selectTyreInfo(state: F1State): Record<string, TyreInfo> {
  const out: Record<string, TyreInfo> = {};
  const lines = state.topics.TimingAppData?.Lines ?? {};
  for (const [num, stints] of Object.entries(selectStints(state))) {
    const current = stints[stints.length - 1];
    const raw = lastStint(asList(lines[num]?.Stints));
    const stops = state.derived.pitStops[num] ?? [];
    const timing = state.topics.TimingData?.Lines?.[num];
    let bestStintLapMs: number | undefined;
    let bestStintLap: number | undefined;
    if (current) {
      for (const l of state.derived.laps[num] ?? []) {
        if (l.lap < current.startLap || l.time === undefined || l.pitIn || l.pitOut) continue;
        if (bestStintLapMs === undefined || l.time < bestStintLapMs) {
          bestStintLapMs = l.time;
          bestStintLap = l.lap;
        }
      }
      // The feed's own best lap of the stint, when the laps themselves weren't seen.
      if (bestStintLapMs === undefined && raw?.LapTime) {
        bestStintLapMs = parseLapTime(raw.LapTime);
        bestStintLap = raw.LapNumber;
      }
    }
    out[num] = {
      compound: current?.compound === 'UNKNOWN' ? undefined : current?.compound,
      isNew: raw?.New === undefined ? undefined : raw.New === 'true',
      age: raw?.TotalLaps,
      stint: stints.length,
      stintLaps: current ? Math.max(0, current.endLap - current.startLap + 1) : 0,
      stintStartLap: current?.startLap,
      bestStintLapMs,
      bestStintLap,
      pitStops: Math.max(stops.length, timing?.NumberOfPitStops ?? 0),
      lastPitLap: stops[stops.length - 1]?.lap,
    };
  }
  return out;
}
