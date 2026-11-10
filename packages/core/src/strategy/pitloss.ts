// How much time a pit stop costs right now.

import type { LapRecord, PitStopRecord } from '../state/state';
import { trackStatusSeverity } from '../state/state';
import { cleanLaps, median } from './pace';

export type PitLossMode = 'normal' | 'sc' | 'vsc';

export interface PitLossTable {
  normal?: number;
  sc?: number;
  vsc?: number;
}

export interface PitLoss {
  ms: number;
  mode: PitLossMode;
  source: 'override' | 'observed' | 'circuit' | 'default';
}

const DEFAULTS: Required<PitLossTable> = { normal: 22_000, sc: 13_500, vsc: 15_000 };

export function pitLossMode(trackStatus: string | undefined): PitLossMode {
  if (trackStatus === '4') return 'sc';
  if (trackStatus === '6' || trackStatus === '7') return 'vsc';
  return 'normal';
}

/**
 * Pit loss observed this session: in-lap + out-lap minus two laps at the driver's pace before the
 * stop, for stops under green-flag conditions.
 */
export function observedPitLoss(
  laps: Record<string, LapRecord[]>,
  stops: Record<string, PitStopRecord[]>,
): number | undefined {
  const samples: number[] = [];
  for (const [num, list] of Object.entries(stops)) {
    const dl = laps[num] ?? [];
    for (const stop of list) {
      const inLap = dl.find((l) => l.lap === stop.lap);
      const outLap = dl.find((l) => l.lap === stop.lap + 1);
      if (!inLap?.time || !outLap?.time) continue;
      if (trackStatusSeverity(inLap.trackStatus) >= 3 || trackStatusSeverity(outLap.trackStatus) >= 3)
        continue;
      const pace = median(
        cleanLaps(dl.filter((l) => l.lap < stop.lap))
          .slice(-3)
          .map((l) => l.time),
      );
      if (pace === undefined) continue;
      const loss = inLap.time + outLap.time - 2 * pace;
      if (loss > 8_000 && loss < 60_000) samples.push(loss);
    }
  }
  return samples.length >= 2 ? median(samples) : undefined;
}

/** Pit loss for the current track status: override, else observed (green only), else circuit data. */
export function currentPitLoss(opts: {
  trackStatus?: string;
  circuit?: PitLossTable;
  observedMs?: number;
  overrideMs?: number;
  mode?: PitLossMode;
}): PitLoss {
  const mode = opts.mode ?? pitLossMode(opts.trackStatus);
  if (opts.overrideMs !== undefined) return { ms: opts.overrideMs, mode, source: 'override' };
  const circuit = opts.circuit?.[mode];
  if (mode === 'normal' && opts.observedMs !== undefined)
    return { ms: opts.observedMs, mode, source: 'observed' };
  if (circuit !== undefined) {
    // Scale neutralised losses by how far this session's green-flag loss is from the circuit value.
    const ratio =
      mode !== 'normal' && opts.observedMs && opts.circuit?.normal
        ? opts.observedMs / opts.circuit.normal
        : 1;
    return { ms: circuit * ratio, mode, source: 'circuit' };
  }
  return { ms: DEFAULTS[mode], mode, source: 'default' };
}

export function parsePitLossTable(
  raw: { normal?: string; sc?: string; vsc?: string } | undefined,
): PitLossTable | undefined {
  if (!raw) return undefined;
  const ms = (v?: string) => (v && Number.isFinite(Number(v)) ? Number(v) * 1000 : undefined);
  return { normal: ms(raw.normal), sc: ms(raw.sc), vsc: ms(raw.vsc) };
}
