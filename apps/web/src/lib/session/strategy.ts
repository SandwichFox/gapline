// Strategy inputs derived from the session state, shared by the Wheel of Doom and undercut panels.

import {
  currentPitLoss,
  gapsToLeader,
  median,
  observedPitLoss,
  parsePitLossTable,
  pendingTimePenaltyMs,
  referencePace,
  selectDriverRows,
  selectPenalties,
  type DriverRow,
  type PendingPenalty,
  type PitLoss,
  type PitLossMode,
  type WheelCar,
} from '@gapline/core';
import { useMemo } from 'react';
import { useCircuit } from '../data/circuit';
import { useSession } from './store';
import { useUi } from '../ui/ui';

export interface StrategyContext {
  rows: DriverRow[];
  cars: WheelCar[];
  gaps: Map<string, number>;
  driver?: DriverRow;
  /** Reference lap time used for the wheel (ms). */
  lapMs: number;
  pitLoss: PitLoss;
  /** Pit loss under green flags, for comparing with a stop under SC/VSC. */
  greenPitLoss: PitLoss;
  /** Pit loss for a given track status, ignoring the manual override. */
  pitLossFor: (mode: PitLossMode) => PitLoss;
  observedPitLossMs?: number;
  /** Open penalties per car. */
  penalties: Record<string, PendingPenalty[]>;
  /** Open time penalties of a car, served at its next stop (ms). */
  penaltyMs: (num: string) => number;
  /** Laps left in the race, when the feed gives a total. */
  lapsLeft?: number;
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
    const penalties = selectPenalties(state);
    const penaltyMs = (num: string) => pendingTimePenaltyMs(penalties[num]);
    const cars: WheelCar[] = rows
      .filter((r) => !r.retired && gaps.has(r.num))
      .map((r) => ({ num: r.num, gapMs: gaps.get(r.num)!, inPit: r.inPit, penaltyMs: penaltyMs(r.num) }));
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
    const table = parsePitLossTable(circuit.data?.pitLoss);
    const pitLoss = currentPitLoss({
      trackStatus: state.topics.TrackStatus?.Status,
      circuit: table,
      observedMs: observed,
      overrideMs: pitLossOverrideMs,
      mode: pitLossMode === 'auto' ? undefined : pitLossMode,
    });
    const pitLossFor = (mode: PitLossMode) => currentPitLoss({ circuit: table, observedMs: observed, mode });
    const greenPitLoss = pitLossFor('normal');
    // The race ends with the leader, so count from the lap the leader is on.
    const total = state.topics.LapCount?.TotalLaps;
    const current = state.topics.LapCount?.CurrentLap;
    const lapsLeft =
      total !== undefined && current !== undefined ? Math.max(0, total - current + 1) : undefined;
    return {
      rows,
      cars,
      gaps,
      driver,
      lapMs,
      pitLoss,
      greenPitLoss,
      pitLossFor,
      observedPitLossMs: observed,
      penalties,
      penaltyMs,
      lapsLeft,
    };
  }, [state, selected, strategyDriver, pitLossMode, pitLossOverrideMs, circuit.data]);
}
