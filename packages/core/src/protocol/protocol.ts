// WebSocket protocol between server and dashboard.

import type { Moment } from '../analysis/moments';
import type { Chapter, ExcitementBin } from '../analysis/replayguide';
import type { SessionMeta } from '../state/session';
import type { F1State } from '../state/state';
import type { CarBatch, PosBatch } from '../state/telemetry';
import type { FeedEvent } from '../state/types';

export const MAX_DELAY_MS = 4 * 3600 * 1000;

// What a client may send; the schema the server checks it against is in ./messages.
export type { ClientMessage } from '../messages';

export interface Capabilities {
  /** Car telemetry (speed, throttle, …) is available. */
  carData: boolean;
  /** Car positions for the track map are available. */
  positions: boolean;
  /** Playback can seek (replays, or live with a buffer). */
  seek: boolean;
  /** Lap-by-lap data only (no sectors, no live gaps). */
  lapsOnly: boolean;
}

export interface LiveStatus {
  connected: boolean;
  transport?: 'websocket' | 'sse';
  authenticated: boolean;
  /** Topics present in the last subscribe response. */
  topics: string[];
  lastMessageAt?: number;
  error?: string;
  sessionKey?: number;
}

/** Points of interest on a replay's timeline. */
export interface Markers {
  laps: { lap: number; t: number }[];
  trackStatus: { t: number; status: string }[];
  sessionStatus: { t: number; status: string }[];
  /** Notable race control messages (red flags, safety cars, penalties). */
  notes: { t: number; kind: 'red' | 'sc' | 'vsc' | 'penalty' | 'chequered'; text: string }[];
  /** The session's key moments, to jump to. */
  moments?: Moment[];
  /** How much happened on each lap (or stretch of the session), for the timeline's heat strip. */
  excitement?: ExcitementBin[];
  /** The session's chapters to jump to: start, safety cars, the pit window, the last laps. */
  chapters?: Chapter[];
}

export interface TelemetrySnapshot {
  car: CarBatch;
  pos: PosBatch;
}

export type ServerMessage =
  | {
      type: 'hello';
      mode: 'live' | 'replay';
      session?: SessionMeta;
      /** Timeline bounds (F1 clock, ms). */
      range?: { start: number; end: number };
      capabilities: Capabilities;
      markers?: Markers;
    }
  /** What a live session has, again: car data and positions begin some time after it opens. */
  | { type: 'capabilities'; capabilities: Capabilities }
  | { type: 'snapshot'; t: number; state: F1State; telemetry: TelemetrySnapshot }
  | { type: 'events'; events: FeedEvent[] }
  | { type: 'telemetry'; car?: CarBatch; pos?: PosBatch }
  | { type: 'clock'; t: number; playing: boolean; speed: number; delayMs?: number }
  | { type: 'status'; live: LiveStatus }
  | { type: 'error'; message: string; code?: string };
