// Sensitivity envelopes, not statistical confidence intervals.
import { simulateExchange, type CarModel, type Exchange } from './undercut';

export type InputSource = 'manual' | 'measured' | 'practice' | 'default';
export type CarSpread = Pick<CarModel, 'paceMs' | 'degMs' | 'freshGainMs' | 'freshDegMs' | 'warmupMs'>;
export interface ExchangeRange extends Exchange {
  lowMs: number;
  highMs: number;
}

export function assumptionSpread(source: InputSource, field: keyof CarSpread): number {
  const base: CarSpread = { paceMs: 250, degMs: 30, freshGainMs: 250, freshDegMs: 30, warmupMs: 250 };
  return base[field] * { measured: 1, manual: 2, practice: 2, default: 4 }[source];
}
function shifted(car: CarModel, spread: CarSpread, slower: boolean): CarModel {
  const sign = slower ? 1 : -1;
  return {
    ...car,
    paceMs: Math.max(1000, car.paceMs + sign * spread.paceMs),
    degMs: car.degMs + sign * spread.degMs,
    freshGainMs: car.freshGainMs - sign * spread.freshGainMs,
    freshDegMs: car.freshDegMs + sign * spread.freshDegMs,
    warmupMs: Math.max(0, car.warmupMs + sign * spread.warmupMs),
  };
}
export function exchangeRange(
  opts: Parameters<typeof simulateExchange>[0] & {
    attackerSpread: CarSpread;
    defenderSpread: CarSpread;
    /** Independent stop-to-stop variation; a shared circuit error would cancel. */
    pitSpreadMs: number;
  },
): ExchangeRange {
  const center = simulateExchange(opts);
  const extreme = (attackerSlower: boolean) =>
    simulateExchange({
      ...opts,
      attacker: shifted(opts.attacker, opts.attackerSpread, attackerSlower),
      defender: shifted(opts.defender, opts.defenderSpread, !attackerSlower),
    }).marginMs;
  return {
    ...center,
    lowMs: Math.min(center.marginMs, extreme(true) - 2 * opts.pitSpreadMs),
    highMs: Math.max(center.marginMs, extreme(false) + 2 * opts.pitSpreadMs),
  };
}
