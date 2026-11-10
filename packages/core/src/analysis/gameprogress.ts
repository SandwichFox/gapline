// The player's progress in the F1 25 game: one summary per recorded game session, and the sessions
// of a track side by side.

import { boxStats, filterLaps } from './lapanalysis';
import type { SessionKind, SessionMeta } from '../state/session';
import type { F1State } from '../state/state';
import type { GameSetup } from '../state/types';

/** Slower laps than this multiple of the session's best don't count towards its consistency. */
const CLEAN_RATIO = 1.07;

export interface GameSessionSummary {
  id: string;
  /** When the session started (ISO). */
  start?: string;
  /** The game's id of the track. */
  trackId?: number;
  /** "Dutch Grand Prix" */
  track: string;
  circuit?: string;
  sessionName: string;
  kind: SessionKind;
  /** The player's timed laps, and those of them that are clean: no pit lap, no neutralised lap, within 107 % of the best. */
  laps: number;
  clean: number;
  bestMs?: number;
  bestLap?: number;
  bestCompound?: string;
  /** The best three sectors put together, from the clean laps. */
  idealMs?: number;
  /** Median and spread (standard deviation) of the clean laps; the spread needs three laps. */
  medianMs?: number;
  stdevMs?: number;
  /** The player's car setup, for sessions recorded with the game's setup packet. */
  setup?: GameSetup;
}

/** What the player did in a game session, from its final state; undefined without a player car. */
export function summarizeGameSession(meta: SessionMeta, state: F1State): GameSessionSummary | undefined {
  const drivers = state.topics.DriverList ?? {};
  const player = Object.keys(drivers).find((num) => drivers[num]?.IsPlayer);
  if (!player) return undefined;
  const all = state.derived.laps[player] ?? [];
  const clean = filterLaps(all, { cutoffRatio: CLEAN_RATIO });
  const best = clean.reduce<(typeof clean)[number] | undefined>(
    (b, l) => (!b || l.time < b.time ? l : b),
    undefined,
  );

  const bestSector = [0, 1, 2].map((i) =>
    clean.reduce<number | undefined>((b, l) => {
      const s = l.sectors[i];
      return s !== undefined && (b === undefined || s < b) ? s : b;
    }, undefined),
  );
  const ideal = bestSector.every((s) => s !== undefined)
    ? bestSector.reduce((a, s) => a! + s!, 0)
    : undefined;
  const stats = boxStats(clean.map((l) => l.time));

  return {
    id: meta.id,
    start: meta.start,
    trackId: state.topics.SessionInfo?.Game?.TrackId,
    track: meta.meetingName,
    circuit: meta.circuitName,
    sessionName: meta.sessionName,
    kind: meta.kind,
    laps: all.filter((l) => l.time !== undefined).length,
    clean: clean.length,
    bestMs: best?.time,
    bestLap: best?.lap,
    bestCompound: best?.compound,
    idealMs: ideal,
    medianMs: stats?.median,
    stdevMs: stats && stats.n >= 3 ? stats.stdev : undefined,
    setup: state.topics.GameSetup,
  };
}

export interface GameProgressResponse {
  sessions: GameSessionSummary[];
  /** Sessions still being worked through: ask again. */
  pending: number;
}

export interface GameTrackProgress {
  /** The game's track id, or the track's name when the game didn't give one. */
  key: string;
  name: string;
  circuit?: string;
  /** Oldest first. */
  sessions: GameSessionSummary[];
  /** The best lap of all sessions: the personal best. */
  best?: GameSessionSummary;
}

/** The sessions by track, the track driven most recently first and each track's sessions oldest first. */
export function tracksOf(sessions: readonly GameSessionSummary[]): GameTrackProgress[] {
  const byTrack = new Map<string, GameTrackProgress>();
  for (const s of [...sessions].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))) {
    const key = s.trackId !== undefined ? String(s.trackId) : s.track;
    const track = byTrack.get(key) ?? { key, name: s.track, circuit: s.circuit, sessions: [] };
    track.sessions.push(s);
    if (s.bestMs !== undefined && (!track.best || s.bestMs < track.best.bestMs!)) track.best = s;
    byTrack.set(key, track);
  }
  const last = (t: GameTrackProgress) => t.sessions.at(-1)?.start ?? '';
  return [...byTrack.values()].sort((a, b) => last(b).localeCompare(last(a)));
}
