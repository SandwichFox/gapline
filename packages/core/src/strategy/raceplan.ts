// Lap-by-lap free-air scenarios, anchored to one driver's current completed-lap data.
export interface CompoundModel {
  /** Fresh-set gain relative to the anchor pace, never relative to the previous stop. */
  gainMs: number;
  degMs: number;
  warmupMs: number;
}
export interface PlannedStop {
  /** Stop before this racing lap; the loss and warm-up are charged on this lap. */
  lap: number;
  compound: string;
  pitLossMs: number;
}
export interface RacePlanInput {
  startLap: number;
  totalLaps: number;
  paceMs: number;
  degMs: number;
  currentCompound: string;
  compounds: Record<string, CompoundModel>;
  stops: PlannedStop[];
  penaltyMs: number;
  usedCompounds: string[];
  requireTwoCompounds: boolean;
}
export interface RacePlanResult {
  totalMs: number;
  laps: { lap: number; timeMs: number; cumulativeMs: number; compound: string; stop: boolean }[];
  compoundRuleMet: boolean;
}
export function simulateRacePlan(input: RacePlanInput): RacePlanResult {
  const { startLap, totalLaps, paceMs, degMs, compounds, stops, penaltyMs } = input;
  if (
    !Number.isInteger(startLap) ||
    !Number.isInteger(totalLaps) ||
    startLap < 1 ||
    totalLaps < startLap ||
    totalLaps > 200 ||
    !Number.isFinite(paceMs) ||
    paceMs <= 0 ||
    !Number.isFinite(degMs) ||
    !Number.isFinite(penaltyMs) ||
    penaltyMs < 0
  )
    throw new Error('Invalid race inputs');
  let previous = startLap - 1;
  for (const stop of stops) {
    const model = compounds[stop.compound];
    if (
      !Number.isInteger(stop.lap) ||
      stop.lap <= previous ||
      stop.lap > totalLaps ||
      !Number.isFinite(stop.pitLossMs) ||
      stop.pitLossMs < 0 ||
      !model ||
      !Object.values(model).every(Number.isFinite) ||
      model.warmupMs < 0
    )
      throw new Error('Invalid stop plan');
    previous = stop.lap;
  }
  const laps: RacePlanResult['laps'] = [];
  let totalMs = 0;
  let compound = input.currentCompound;
  let fittedAt: number | undefined;
  let stopIndex = 0;
  const used = new Set([...input.usedCompounds, compound]);
  for (let lap = startLap; lap <= totalLaps; lap++) {
    const stop = stops[stopIndex]?.lap === lap ? stops[stopIndex++]! : undefined;
    if (stop) {
      compound = stop.compound;
      fittedAt = lap;
      used.add(compound);
    }
    const model = compounds[compound];
    let timeMs =
      fittedAt === undefined
        ? paceMs + degMs * (lap - startLap + 1)
        : paceMs - model!.gainMs + model!.degMs * (lap - fittedAt);
    if (stop) timeMs += stop.pitLossMs + model!.warmupMs + (stopIndex === 1 ? penaltyMs : 0);
    if (!Number.isFinite(timeMs) || timeMs <= 0) throw new Error('Invalid lap time');
    totalMs += timeMs;
    laps.push({ lap, timeMs, cumulativeMs: totalMs, compound, stop: Boolean(stop) });
  }
  // An unserved time penalty remains due at the finish.
  if (!stops.length) {
    totalMs += penaltyMs;
    laps[laps.length - 1]!.cumulativeMs += penaltyMs;
    laps[laps.length - 1]!.timeMs += penaltyMs;
  }
  const wet = used.has('WET') || used.has('INTERMEDIATE');
  const dryCount = ['SOFT', 'MEDIUM', 'HARD'].filter((c) => used.has(c)).length;
  return { totalMs, laps, compoundRuleMet: !input.requireTwoCompounds || wet || dryCount >= 2 };
}
