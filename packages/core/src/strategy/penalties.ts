// Penalties from race control messages, as far as they change strategy: time penalties are served
// at the next stop (or added to the race time), drive-throughs and stop-and-gos cost a pass
// through the pit lane.
//
// Message formats seen in the feed:
//   FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE
//   FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK …
//   FIA STEWARDS: DRIVE THROUGH PENALTY FOR CAR 10 (GAS) - …
//   FIA STEWARDS: 10 SECOND STOP/GO PENALTY FOR CAR 18 (STR) - …

import { selectRaceControl, type DriverRow } from '../state/selectors';
import type { F1State } from '../state/state';
import { parseGap } from '../state/time';

export type PenaltyKind = 'time' | 'driveThrough' | 'stopGo';

export interface Penalty {
  kind: PenaltyKind;
  /** Seconds for time and stop-and-go penalties. */
  seconds?: number;
  num: string;
  reason?: string;
  served: boolean;
}

export interface PendingPenalty extends Penalty {
  /** Time the penalty was issued (F1 clock, ms). */
  t?: number;
}

const PATTERN =
  /^(?:FIA STEWARDS:\s*)?(PENALTY SERVED\s*-\s*)?(?:(\d+)\s*SECOND\s+(TIME|STOP\/GO)\s+PENALTY|(DRIVE[\s-]THROUGH)\s+PENALTY)\s+FOR\s+CAR\s+(\d+)\b[^-]*(?:-\s*(.+?))?\s*(?:\(\d{1,2}:\d{2}(?::\d{2})?\))?$/i;

export function parsePenalty(message: string | undefined): Penalty | undefined {
  const m = message ? PATTERN.exec(message.trim()) : null;
  if (!m) return undefined;
  const kind: PenaltyKind = m[4] ? 'driveThrough' : m[3]!.toUpperCase() === 'TIME' ? 'time' : 'stopGo';
  return {
    kind,
    seconds: m[2] ? Number(m[2]) : undefined,
    num: m[5]!,
    reason: m[6]?.trim() || undefined,
    served: Boolean(m[1]),
  };
}

const sameAs = (a: Penalty, b: Penalty) => a.num === b.num && a.kind === b.kind && a.seconds === b.seconds;

/** Penalties issued and not yet served, per car. */
export function selectPenalties(state: F1State): Record<string, PendingPenalty[]> {
  const pending: PendingPenalty[] = [];
  // selectRaceControl lists newest first.
  for (const msg of [...selectRaceControl(state)].reverse()) {
    const p = parsePenalty(msg.Message);
    if (!p) continue;
    if (!p.served) {
      pending.push({ ...p, t: msg.t });
      continue;
    }
    // Match the served penalty to the oldest open one, preferring the same reason.
    let i = pending.findIndex((q) => sameAs(q, p) && q.reason === p.reason);
    if (i < 0) i = pending.findIndex((q) => sameAs(q, p));
    if (i >= 0) pending.splice(i, 1);
  }
  const out: Record<string, PendingPenalty[]> = {};
  for (const p of pending) (out[p.num] ??= []).push(p);
  return out;
}

/** Stationary time a car has to add at its next stop for open time penalties (ms). */
export function pendingTimePenaltyMs(penalties: PendingPenalty[] | undefined): number {
  return (penalties ?? [])
    .filter((p) => p.kind === 'time')
    .reduce((sum, p) => sum + (p.seconds ?? 0) * 1000, 0);
}

/** Stationary time of an average stop, used to size a drive-through (ms). */
export const STATIONARY_MS = 2500;

/**
 * Cost of serving one penalty that needs its own pass through the pit lane (ms): a drive-through
 * is the pit loss without the stationary time; a stop-and-go adds its seconds to that.
 */
export function penaltyPassMs(p: Penalty, pitLossMs: number): number {
  const drive = Math.max(0, pitLossMs - STATIONARY_MS);
  if (p.kind === 'driveThrough') return drive;
  if (p.kind === 'stopGo') return drive + (p.seconds ?? 0) * 1000;
  return (p.seconds ?? 0) * 1000;
}

/** Open penalties as the tower shows them: "+5s" for time penalties (added up), "DT", "SG10". */
export function penaltyLabel(penalties: PendingPenalty[] | undefined): string | undefined {
  if (!penalties?.length) return undefined;
  const time = pendingTimePenaltyMs(penalties) / 1000;
  const parts = [
    ...(time ? [`+${time}s`] : []),
    ...penalties.filter((p) => p.kind === 'driveThrough').map(() => 'DT'),
    ...penalties.filter((p) => p.kind === 'stopGo').map((p) => `SG${p.seconds ?? ''}`),
  ];
  return parts.join(' ') || undefined;
}

export interface Classified {
  row: DriverRow;
  /** Open time penalties, added to its race time (ms). */
  penaltyMs: number;
  /** Behind the winner with them: a time (ms), or whole laps. */
  gap: { ms: number } | { laps: number } | undefined;
}

/**
 * The race order as it will be classified: time penalties still open at the end are added to the
 * cars' race times, which can move them down. Cars a lap or more down stay behind those on the
 * lead lap, and cars out of the race behind everyone. Gaps are to the new winner.
 */
export function classifyWithPenalties(
  rows: readonly DriverRow[],
  penalties: Record<string, PendingPenalty[]>,
): Classified[] {
  const timed = rows
    .filter((r) => r.position !== undefined)
    .map((row) => {
      const g = row.position === 1 ? { kind: 'leader' as const } : parseGap(row.gapToLeader);
      const penaltyMs = pendingTimePenaltyMs(penalties[row.num]);
      return {
        row,
        penaltyMs,
        laps: g.kind === 'laps' ? g.laps : 0,
        ms: g.kind === 'time' ? g.ms + penaltyMs : g.kind === 'leader' ? penaltyMs : undefined,
      };
    });
  timed.sort(
    (a, b) =>
      Number(a.row.retired) - Number(b.row.retired) ||
      a.laps - b.laps ||
      (a.ms ?? Infinity) - (b.ms ?? Infinity) ||
      a.row.position! - b.row.position!,
  );
  const winner = timed[0]?.ms ?? 0;
  return timed.map(({ row, penaltyMs, laps, ms }) => ({
    row,
    penaltyMs,
    gap: laps ? { laps } : ms !== undefined ? { ms: ms - winner } : undefined,
  }));
}
