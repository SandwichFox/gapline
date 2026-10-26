// Strategy inputs derived from the session state, shared by the Wheel of Doom and undercut panels.

import {
  currentPitLoss,
  gapsToLeader,
  median,
  observedPitLoss,
  parsePitLossTable,
  referencePace,
  selectDriverRows,
  type DriverRow,
  type PitLoss,
  type WheelCar,
} from '@f1dash/core';
import { useMemo } from 'react';
import { useCircuit } from './circuit';
import { useSession } from './store';
import { useUi } from './ui';

export interface StrategyContext {
  rows: DriverRow[];
  cars: WheelCar[];
  gaps: Map<string, number>;
  driver?: DriverRow;
  /** Reference lap time used for the wheel (ms). */
  lapMs: number;
  pitLoss: PitLoss;
  observedPitLossMs?: number;
}

export function useStrategy(): StrategyContext {
  const state = useSession((s) => s.state);
  const { selected, strategyDriver, pitLossMode, pitLossOverrideMs } = useUi();
  const info = state.topics.SessionInfo;
  const year = info?.StartDate ? Number(info.StartDate.slice(0, 4)) : undefined;
  const circuit = useCircuit(info?.Meeting?.Circuit?.Key, year);

  return useMemo(() => {
    const rows = selectDriverRows(state);
    const gaps = gapsToLeader(rows, state.derived.points);
    const cars: WheelCar[] = rows
      .filter((r) => !r.retired && gaps.has(r.num))
      .map((r) => ({ num: r.num, gapMs: gaps.get(r.num)!, inPit: r.inPit }));
    const driver = rows.find((r) => r.num === (strategyDriver ?? selected)) ?? rows.find((r) => !r.retired);
    const leader = rows[0]?.num;
    const lapMs =
      (driver ? referencePace(state.derived.laps[driver.num] ?? []) : undefined) ??
      (leader ? referencePace(state.derived.laps[leader] ?? []) : undefined) ??
      median(
        rows
          .map((r) => referencePace(state.derived.laps[r.num] ?? []))
          .filter((x): x is number => x !== undefined),
      ) ??
      90_000;
    const observed = observedPitLoss(state.derived.laps, state.derived.pitStops);
    const pitLoss = currentPitLoss({
      trackStatus: state.topics.TrackStatus?.Status,
      circuit: parsePitLossTable(circuit.data?.pitLoss),
      observedMs: observed,
      overrideMs: pitLossOverrideMs,
      mode: pitLossMode === 'auto' ? undefined : pitLossMode,
    });
    return { rows, cars, gaps, driver, lapMs, pitLoss, observedPitLossMs: observed };
  }, [state, selected, strategyDriver, pitLossMode, pitLossOverrideMs, circuit.data]);
}
