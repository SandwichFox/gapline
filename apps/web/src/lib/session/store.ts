// Session state on the client: everything the server streams for the joined session.

import { create } from 'zustand';
import {
  applyEvents,
  createState,
  type Capabilities,
  type F1State,
  type LiveStatus,
  type Markers,
  type ServerMessage,
  type SessionMeta,
} from '@gapline/core';
import { TelemetryBuffer } from './telemetry-buffer';

export interface PlaybackClock {
  /** Session time at `at`. */
  t: number;
  /** performance.now() when `t` was received. */
  at: number;
  playing: boolean;
  speed: number;
  delayMs: number;
}

export interface SessionState {
  connection: 'idle' | 'connecting' | 'open' | 'closed';
  mode?: 'live' | 'replay';
  session?: SessionMeta;
  range?: { start: number; end: number };
  capabilities?: Capabilities;
  markers?: Markers;
  state: F1State;
  /** Bumped when a snapshot replaces the state (seek, session change). */
  epoch: number;
  clock: PlaybackClock;
  liveStatus?: LiveStatus;
  error?: { message: string; code?: string };
  telemetry: TelemetryBuffer;
  telemetryVersion: number;
  handle(msg: ServerMessage): void;
  setConnection(c: SessionState['connection']): void;
  reset(): void;
}

const initialClock: PlaybackClock = { t: 0, at: 0, playing: false, speed: 1, delayMs: 0 };

export const useSession = create<SessionState>()((set, get) => ({
  connection: 'idle',
  state: createState(),
  epoch: 0,
  clock: initialClock,
  telemetry: new TelemetryBuffer(),
  telemetryVersion: 0,

  setConnection: (connection) => set({ connection }),

  reset: () => {
    get().telemetry.clear();
    set({
      mode: undefined,
      session: undefined,
      range: undefined,
      capabilities: undefined,
      markers: undefined,
      state: createState(),
      clock: initialClock,
      error: undefined,
      epoch: get().epoch + 1,
    });
  },

  handle: (msg) => {
    switch (msg.type) {
      case 'hello':
        set({
          mode: msg.mode,
          session: msg.session,
          range: msg.range,
          capabilities: msg.capabilities,
          markers: msg.markers,
          error: undefined,
        });
        break;
      case 'capabilities':
        set({ capabilities: msg.capabilities });
        break;
      case 'snapshot': {
        const tb = get().telemetry;
        tb.clear();
        tb.add(msg.telemetry.car, msg.telemetry.pos);
        set({ state: msg.state, epoch: get().epoch + 1, telemetryVersion: tb.version });
        break;
      }
      case 'events':
        set({ state: applyEvents(get().state, msg.events) });
        break;
      case 'telemetry': {
        const tb = get().telemetry;
        tb.add(msg.car, msg.pos);
        set({ telemetryVersion: tb.version });
        break;
      }
      case 'clock': {
        const range = get().range;
        set({
          clock: {
            t: msg.t,
            at: performance.now(),
            playing: msg.playing,
            speed: msg.speed,
            delayMs: msg.delayMs ?? 0,
          },
          // Live timelines grow; keep the scrubber's end current.
          ...(range && msg.t > range.end ? { range: { ...range, end: msg.t } } : {}),
        });
        break;
      }
      case 'status':
        set({ liveStatus: msg.live });
        break;
      case 'error':
        set({ error: { message: msg.message, code: msg.code } });
        break;
    }
  },
}));

/** Current playback time, extrapolated from the last clock message. */
export function playbackNow(clock: PlaybackClock = useSession.getState().clock): number {
  if (!clock.playing) return clock.t;
  return clock.t + (performance.now() - clock.at) * clock.speed;
}

/**
 * For the maps' moving cars: a function giving, each frame, the time to draw the cars at. That is
 * just behind the newest position samples (smoothed), so that there are samples either side to
 * interpolate between. Undefined before there are any.
 */
export function carFrameClock(): () => number | undefined {
  let lag: number | undefined;
  let last = performance.now();
  return () => {
    const { telemetry, clock } = useSession.getState();
    const now = playbackNow(clock);
    let newest = -Infinity;
    for (const samples of telemetry.pos.values())
      newest = Math.max(newest, samples[samples.length - 1]?.[0] ?? -Infinity);
    if (!Number.isFinite(newest)) return undefined;
    const wall = performance.now();
    const dt = Math.min(1000, wall - last);
    last = wall;
    const observed = Math.max(0, now - newest);
    // Samples arrive in bursts, so `observed` saws up and down by a few hundred ms. Following it
    // closely would speed the cars up and slow them down with every burst: the lag follows its
    // average over a few seconds instead, and jumps only when far off (a seek, a stalled feed).
    lag =
      lag === undefined || Math.abs(observed - lag) > 2000 * Math.max(1, clock.speed)
        ? observed
        : lag + (observed - lag) * (1 - Math.exp(-dt / 3000));
    return now - lag - 300 * Math.max(1, clock.speed);
  };
}

/**
 * The session is over for good: F1 has archived it or closed its timing. Live then shows what is
 * left of it, so what belongs to a running session (the live badge, the track status) goes.
 */
export function selectSessionEnded(s: SessionState): boolean {
  const topics = s.state.topics;
  return (
    topics.SessionInfo?.ArchiveStatus?.Status === 'Complete' ||
    ['Finalised', 'Ends'].includes(topics.SessionStatus?.Status ?? '')
  );
}
