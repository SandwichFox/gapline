// The race prediction for the session playing: worked out again each time the leader completes a
// lap, from the laps up to the playback position only (a replay gives nothing away). The chances
// lap by lap for the chart are worked out in the background, a lap at a time, and kept.

import {
  kindOfInfo,
  pendingTimePenaltyMs,
  predictionInput,
  predictRace,
  selectPenalties,
  type F1State,
  type RacePrediction,
} from '@gapline/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from './store';
import { useStrategy } from './strategy';

/** Runs for the prediction now, and for each earlier lap of the chart. */
const RUNS = 1000;
const HISTORY_RUNS = 200;

export type PredictionStatus = 'ok' | 'notRace' | 'waiting';

export interface PredictionView {
  status: PredictionStatus;
  current?: RacePrediction;
  /** Win chance per lap and car (lap → number → 0..1), up to the current lap. */
  history: Map<number, Record<string, number>>;
}

/** Laps the leader has completed. */
export function leaderLaps(state: F1State): number {
  let k = 0;
  for (const laps of Object.values(state.derived.laps)) k = Math.max(k, laps.at(-1)?.lap ?? 0);
  return k;
}

const winsOf = (p: RacePrediction) => Object.fromEntries(p.odds.map((o) => [o.num, o.win]));

export function usePrediction(): PredictionView {
  const state = useSession((s) => s.state);
  const sessionId = useSession((s) => s.session?.id);
  const strategy = useStrategy();
  const kind = kindOfInfo(state.topics.SessionInfo);
  const total = state.topics.LapCount?.TotalLaps;
  const lap = leaderLaps(state);
  const pitLossMs = Math.round(strategy.greenPitLoss.ms);
  const scPitLossMs = Math.round(strategy.pitLossFor('sc').ms);

  // Read when the lap changes, not with every update of the state.
  const stateRef = useRef(state);
  stateRef.current = state;

  const current = useMemo(() => {
    const s = stateRef.current;
    const penalties = selectPenalties(s);
    const penaltiesMs = Object.fromEntries(
      Object.keys(penalties).map((num) => [num, pendingTimePenaltyMs(penalties[num])]),
    );
    const input = predictionInput({
      laps: s.derived.laps,
      upToLap: lap,
      totalLaps: total,
      kind,
      pitLossMs,
      scPitLossMs,
      penaltiesMs,
    });
    return input ? predictRace(input, { runs: RUNS }) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new session starts afresh
  }, [sessionId, lap, total, kind, pitLossMs, scPitLossMs]);

  // Earlier laps, kept per session: the laps driven up to them don't change.
  const cache = useRef<{ id?: string; laps: Map<number, Record<string, number>> }>({ laps: new Map() });
  if (cache.current.id !== sessionId) cache.current = { id: sessionId, laps: new Map() };
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!current) return;
    let next = 1;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const laps = cache.current.laps;
      while (next < lap && laps.has(next)) next++;
      if (next >= lap) return;
      const input = predictionInput({
        laps: stateRef.current.derived.laps,
        upToLap: next,
        totalLaps: total,
        kind,
        pitLossMs,
        scPitLossMs,
      });
      laps.set(next, input ? winsOf(predictRace(input, { runs: HISTORY_RUNS })) : {});
      setVersion((v) => v + 1);
      timer = setTimeout(step, 0);
    };
    timer = setTimeout(step, 50);
    return () => clearTimeout(timer);
  }, [current, lap, total, kind, pitLossMs, scPitLossMs]);

  const history = new Map<number, Record<string, number>>();
  for (const [k, v] of cache.current.laps) if (k < lap) history.set(k, v);
  if (current) history.set(lap, winsOf(current));

  if (kind !== 'race' && kind !== 'sprint') return { status: 'notRace', history };
  if (!current) return { status: 'waiting', history };
  return { status: 'ok', current, history };
}
