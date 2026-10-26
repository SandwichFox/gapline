// The best lap for a car's remaining stop, using the same lap model as the undercut simulation:
// the current tyres keep degrading until the stop, the fresh set starts faster and degrades too.

import { lapTimes, type CarModel } from './undercut';

export interface PitWindow {
  /** Laps from now until the best stop (0 = pit at the end of the next lap). */
  bestAfter: number;
  /** Earliest and latest stop (laps from now) within `toleranceMs` of the best. */
  fromAfter: number;
  toAfter: number;
  /** Race time over the remaining laps for each stop lap (index = laps from now). */
  totalsMs: number[];
  /** Race time without another stop, for comparison. */
  noStopMs: number;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** One remaining stop within `lapsLeft` laps. Undefined when fewer than two laps are left. */
export function optimalStop(opts: {
  car: CarModel;
  lapsLeft: number;
  pitLossMs: number;
  toleranceMs?: number;
}): PitWindow | undefined {
  const { car, lapsLeft, pitLossMs, toleranceMs = 1000 } = opts;
  if (lapsLeft < 2) return undefined;
  const totalsMs: number[] = [];
  for (let k = 0; k < lapsLeft; k++) totalsMs.push(sum(lapTimes(car, k, lapsLeft, pitLossMs)));
  let bestAfter = 0;
  totalsMs.forEach((t, k) => {
    if (t < totalsMs[bestAfter]!) bestAfter = k;
  });
  const limit = totalsMs[bestAfter]! + toleranceMs;
  let fromAfter = bestAfter;
  let toAfter = bestAfter;
  while (fromAfter > 0 && totalsMs[fromAfter - 1]! <= limit) fromAfter--;
  while (toAfter < totalsMs.length - 1 && totalsMs[toAfter + 1]! <= limit) toAfter++;
  return {
    bestAfter,
    fromAfter,
    toAfter,
    totalsMs,
    noStopMs: sum(lapTimes(car, lapsLeft, lapsLeft, pitLossMs)),
  };
}
