// Pit stop averages: time in the pit lane (entry to exit) and stationary time, overall and per team.

import type { PitStopRecord } from '../state/state';
import { median } from '../strategy/pace';

export interface PitStat {
  /** Stops with a pit lane time. */
  n: number;
  laneAvgMs?: number;
  laneBestMs?: number;
  /** Stops with a stationary time. */
  stopN: number;
  stopAvgMs?: number;
  stopBestMs?: number;
}

export interface PitStopStats {
  overall: PitStat;
  byTeam: Record<string, PitStat>;
}

interface Limits {
  laneMax: number;
  stopMin: number;
  stopMax: number;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const defined = (values: (number | undefined)[]) => values.filter((v): v is number => v !== undefined);

function stat(stops: PitStopRecord[], l: Limits): PitStat {
  const lane = defined(stops.map((s) => s.laneMs)).filter((v) => v <= l.laneMax);
  const stop = defined(stops.map((s) => s.stopMs)).filter((v) => v >= l.stopMin && v <= l.stopMax);
  return {
    n: lane.length,
    laneAvgMs: lane.length ? mean(lane) : undefined,
    laneBestMs: lane.length ? Math.min(...lane) : undefined,
    stopN: stop.length,
    stopAvgMs: stop.length ? mean(stop) : undefined,
    stopBestMs: stop.length ? Math.min(...stop) : undefined,
  };
}

/**
 * Average pit lane and stationary times. Repairs, stop-and-go penalties and time penalties served at
 * the stop take far longer than the field's median and say nothing about a normal stop, so they are
 * left out; stationary times under 1.5 s are timing glitches. The field's limits apply to every team.
 */
export function pitStopStats(
  pitStops: Record<string, PitStopRecord[]>,
  teamOf: (num: string) => string | undefined,
): PitStopStats {
  const all = Object.values(pitStops).flat();
  const laneMedian = median(defined(all.map((s) => s.laneMs)));
  const stopMedian = median(defined(all.map((s) => s.stopMs)).filter((v) => v >= 1500));
  const limits: Limits = {
    laneMax: laneMedian === undefined ? Infinity : laneMedian * 1.6,
    stopMin: 1500,
    stopMax: stopMedian === undefined ? Infinity : stopMedian * 2,
  };
  const teams: Record<string, PitStopRecord[]> = {};
  for (const [num, list] of Object.entries(pitStops)) {
    const team = teamOf(num);
    if (team) (teams[team] ??= []).push(...list);
  }
  const byTeam: Record<string, PitStat> = {};
  for (const [team, list] of Object.entries(teams)) byTeam[team] = stat(list, limits);
  return { overall: stat(all, limits), byTeam };
}
