// A per-client playback position over a timeline. Live is a cursor at (now − delay) on a growing
// timeline; replay is a cursor that advances with wall time × speed. Both send the same messages.

import type { Capabilities, CarBatch, PosBatch, ServerMessage, SessionMeta } from '@gapline/core';
import { isGameSession, upperBound } from '@gapline/core';
import { computeMarkers } from './markers';
import type { Timeline } from './timeline';

export interface CursorOptions {
  mode: 'live' | 'replay';
  send: (msg: ServerMessage) => void;
  /** Current time on F1's clock (live mode). */
  liveNow?: () => number;
  /** Wall clock in ms, injectable for tests. */
  wallNow?: () => number;
}

const CAR_SNAPSHOT_MS = 30_000;
const POS_SNAPSHOT_MS = 5_000;
const CLOCK_EVERY_MS = 1_000;

export class PlaybackCursor {
  pos = 0;
  playing = true;
  speed = 1;
  delayMs = 0;
  focus = new Set<string>();
  private timeline!: Timeline;
  private nextIndex = 0;
  private carIdx = new Map<string, number>();
  private posIdx = new Map<string, number>();
  private lastWall: number;
  private lastClock = 0;
  private capabilities?: Capabilities;
  private readonly wallNow: () => number;

  constructor(private readonly opts: CursorOptions) {
    this.wallNow = opts.wallNow ?? (() => performance.now());
    this.lastWall = this.wallNow();
  }

  get mode() {
    return this.opts.mode;
  }

  /** Attaches a timeline, sends hello + snapshot at `t` (default: start of the session). */
  attach(timeline: Timeline, meta: SessionMeta | undefined, t?: number): void {
    this.timeline = timeline;
    this.capabilities = capabilitiesOf(timeline, this.opts.mode);
    this.opts.send({
      type: 'hello',
      mode: this.opts.mode,
      session: meta,
      range: { start: timeline.start, end: timeline.end },
      capabilities: this.capabilities,
      ...(this.opts.mode === 'replay'
        ? { markers: (timeline.markers ??= computeMarkers(timeline.head)) }
        : {}),
    });
    if (this.opts.mode === 'live') this.seek(this.liveTarget());
    else this.seek(t ?? defaultStart(timeline));
  }

  seek(t: number): void {
    const tl = this.timeline;
    if (!tl) return;
    if (this.opts.mode === 'live') {
      const now = this.liveNow();
      const target = Math.min(Math.max(t, tl.start), now);
      this.delayMs = now - target;
      this.pos = target;
    } else {
      this.pos = Math.min(Math.max(t, tl.start), tl.end);
    }
    this.nextIndex = tl.indexAfter(this.pos);
    this.carIdx = indexTracks(tl.car, this.pos);
    this.posIdx = indexTracks(tl.pos, this.pos);
    const car = tl.telemetryBetween(this.pos - CAR_SNAPSHOT_MS, this.pos).car;
    const pos = tl.telemetryBetween(this.pos - POS_SNAPSHOT_MS, this.pos).pos;
    this.opts.send({ type: 'snapshot', t: this.pos, state: tl.stateAt(this.pos), telemetry: { car, pos } });
    this.lastWall = this.wallNow();
    this.sendClock();
  }

  play(): void {
    if (!this.timeline) return;
    if (this.opts.mode === 'live' && !this.playing) this.delayMs = Math.max(0, this.liveNow() - this.pos);
    if (this.opts.mode === 'replay' && this.pos >= this.timeline.end) this.seek(this.timeline.start);
    this.playing = true;
    this.lastWall = this.wallNow();
    this.sendClock();
  }

  pause(): void {
    this.playing = false;
    this.sendClock();
  }

  setSpeed(speed: number): void {
    if (this.opts.mode === 'replay') this.speed = speed;
    this.sendClock();
  }

  setDelay(delayMs: number): void {
    if (this.opts.mode !== 'live') return;
    this.playing = true;
    this.seek(this.liveNow() - delayMs);
  }

  /** Advances the playback position and sends everything between the old and new position. */
  tick(): void {
    const tl = this.timeline;
    if (!tl) return;
    const wall = this.wallNow();
    const elapsed = wall - this.lastWall;
    this.lastWall = wall;

    if (this.opts.mode === 'live') {
      if (this.playing) this.pos = this.liveTarget();
    } else if (this.playing) {
      this.pos = Math.min(tl.end, this.pos + elapsed * this.speed);
      if (this.pos >= tl.end) {
        this.playing = false;
        this.sendClock();
      }
    }

    const end = tl.indexAfter(this.pos);
    if (end > this.nextIndex) {
      this.opts.send({ type: 'events', events: tl.events.slice(this.nextIndex, end) });
      this.nextIndex = end;
    }

    const car: CarBatch = advanceTracks(tl.car, this.carIdx, this.pos);
    const pos: PosBatch = advanceTracks(tl.pos, this.posIdx, this.pos);
    const thinned = this.speed > 4 && this.focus.size > 0 ? pick(car, this.focus) : car;
    if (Object.keys(thinned).length || Object.keys(pos).length) {
      this.opts.send({ type: 'telemetry', car: thinned, pos });
    }

    if (wall - this.lastClock >= CLOCK_EVERY_MS) this.sendClock();
    if (this.opts.mode === 'live') this.updateCapabilities();
  }

  /** A live session opens without car data and positions; they come once the cars run. */
  private updateCapabilities(): void {
    const now = capabilitiesOf(this.timeline, this.opts.mode);
    const was = this.capabilities;
    if (was && (Object.keys(now) as (keyof Capabilities)[]).every((k) => now[k] === was[k])) return;
    this.capabilities = now;
    this.opts.send({ type: 'capabilities', capabilities: now });
  }

  private liveNow(): number {
    return this.opts.liveNow?.() ?? Date.now();
  }

  private liveTarget(): number {
    // Without a delay, forward everything as it arrives rather than waiting on clock-skew jitter.
    if (this.delayMs < 1000) return Math.max(this.timeline.end, this.liveNow());
    return Math.max(this.timeline.start, this.liveNow() - this.delayMs);
  }

  private sendClock(): void {
    this.lastClock = this.wallNow();
    this.opts.send({
      type: 'clock',
      t: this.pos,
      playing: this.playing,
      speed: this.opts.mode === 'live' ? 1 : this.speed,
      ...(this.opts.mode === 'live' ? { delayMs: this.delayMs } : {}),
    });
  }
}

export function capabilitiesOf(tl: Timeline, mode: 'live' | 'replay'): Capabilities {
  const lapsOnly = tl.meta?.id.startsWith('jolpica-') ?? false;
  // The game sends car data and positions from the start, though not yet when its session opens.
  const game = isGameSession(tl.meta?.id ?? '');
  return {
    carData: tl.hasCarData || game,
    positions: tl.hasPositions || game,
    seek: mode === 'replay' || tl.events.length > 0,
    lapsOnly,
  };
}

/** Replays start shortly before the session goes live, if that is known. */
export function defaultStart(tl: Timeline): number {
  const started = tl.head.derived.sessionStatusLog.find((s) => s.status === 'Started');
  return started ? Math.max(tl.start, started.t - 15_000) : tl.start;
}

function indexTracks<T extends readonly number[]>(tracks: Map<string, T[]>, t: number): Map<string, number> {
  const idx = new Map<string, number>();
  for (const [drv, track] of tracks) idx.set(drv, upperBound(track, t));
  return idx;
}

function advanceTracks<T extends readonly number[]>(
  tracks: Map<string, T[]>,
  idx: Map<string, number>,
  t: number,
): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const [drv, track] of tracks) {
    const from = idx.get(drv) ?? 0;
    let to = from;
    while (to < track.length && (track[to]![0] as number) <= t) to++;
    if (to > from) {
      out[drv] = track.slice(from, to);
      idx.set(drv, to);
    }
  }
  return out;
}

function pick<T>(batch: Record<string, T>, keys: Set<string>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of keys) if (batch[k]) out[k] = batch[k];
  return out;
}
