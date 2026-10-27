// WebSocket protocol between server and dashboard.

import { z } from 'zod';
import type { SessionMeta } from './session';
import type { F1State } from './state';
import type { CarBatch, PosBatch } from './telemetry';
import type { FeedEvent } from './types';

export const MAX_DELAY_MS = 4 * 3600 * 1000;

/** The key that ties overlays to the dashboard they follow (see the server's ws/channels). */
export const OverlayChannel = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join-live'), delayMs: z.number().min(0).max(MAX_DELAY_MS).optional() }),
  /** The session the F1 25 game sends to this server (see the server's game/). */
  z.object({ type: z.literal('join-game'), delayMs: z.number().min(0).max(MAX_DELAY_MS).optional() }),
  z.object({
    type: z.literal('join-replay'),
    sessionId: z.string().min(1).max(64),
    t: z.number().optional(),
    speed: z.number().min(0.25).max(64).optional(),
    paused: z.boolean().optional(),
  }),
  z.object({ type: z.literal('play') }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('seek'), t: z.number() }),
  z.object({ type: z.literal('speed'), speed: z.number().min(0.25).max(64) }),
  z.object({ type: z.literal('delay'), delayMs: z.number().min(0).max(MAX_DELAY_MS) }),
  z.object({ type: z.literal('focus'), drivers: z.array(z.string().max(4)).max(30) }),
  /** A dashboard: overlays following this channel show what it plays. */
  z.object({ type: z.literal('publish'), channel: OverlayChannel }),
  /** An overlay: show what the dashboard publishing on this channel plays. */
  z.object({ type: z.literal('follow'), channel: OverlayChannel }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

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
  | { type: 'snapshot'; t: number; state: F1State; telemetry: TelemetrySnapshot }
  | { type: 'events'; events: FeedEvent[] }
  | { type: 'telemetry'; car?: CarBatch; pos?: PosBatch }
  | { type: 'clock'; t: number; playing: boolean; speed: number; delayMs?: number }
  | { type: 'status'; live: LiveStatus }
  | { type: 'error'; message: string; code?: string };
