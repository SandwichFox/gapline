// Two-car pit stop simulation for undercut and overcut decisions.
//
// Each car runs on its current tyres at `paceMs + degMs * lap` until it stops. The lap after the
// stop costs `pitLossMs` (in-lap and out-lap loss together) plus a cold-tyre `warmupMs`, then the
// car runs at `paceMs - freshGainMs + freshDegMs * (laps since stop - 1)`. Comparing summed lap
// times after both cars have stopped gives the gap between them.

export interface CarModel {
  paceMs: number;
  degMs: number;
  freshGainMs: number;
  freshDegMs: number;
  warmupMs: number;
  /** Open time penalty served during the stop (ms). */
  penaltyMs?: number;
}

export interface Exchange {
  /** Laps between the first and the second car's stop. */
  k: number;
  /** Gap of the attacker to the defender after both stopped (ms, positive = still behind). */
  gapAfterMs: number;
  /** Attacker's margin (ms, positive = ahead after the exchange). */
  marginMs: number;
  verdict: 'yes' | 'close' | 'no';
}

export function lapTimes(car: CarModel, stopAfterLap: number, laps: number, pitLossMs: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= laps; i++) {
    if (i <= stopAfterLap) out.push(car.paceMs + car.degMs * i);
    else if (i === stopAfterLap + 1)
      out.push(car.paceMs - car.freshGainMs + pitLossMs + car.warmupMs + (car.penaltyMs ?? 0));
    else out.push(car.paceMs - car.freshGainMs + car.freshDegMs * (i - stopAfterLap - 2));
  }
  return out;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function verdictOf(marginMs: number, closeMs = 500): Exchange['verdict'] {
  return marginMs > closeMs ? 'yes' : marginMs < -closeMs ? 'no' : 'close';
}

/**
 * The attacker is `gapMs` behind the defender. Undercut: attacker stops now, defender k laps later.
 * Overcut: defender stops now, attacker k laps later.
 */
export function simulateExchange(opts: {
  attacker: CarModel;
  defender: CarModel;
  gapMs: number;
  pitLossMs: number;
  k: number;
  kind: 'undercut' | 'overcut';
}): Exchange {
  const { attacker, defender, gapMs, pitLossMs, k, kind } = opts;
  const laps = k + 2;
  const aStop = kind === 'undercut' ? 0 : k;
  const dStop = kind === 'undercut' ? k : 0;
  const gapAfter =
    gapMs + sum(lapTimes(attacker, aStop, laps, pitLossMs)) - sum(lapTimes(defender, dStop, laps, pitLossMs));
  return { k, gapAfterMs: gapAfter, marginMs: -gapAfter, verdict: verdictOf(-gapAfter) };
}
