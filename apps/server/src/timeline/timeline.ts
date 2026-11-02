// A session as an ordered list of events, with periodic state keyframes for fast seeking and
// per-driver telemetry tracks kept outside the event list.

import {
  applyEvent,
  createState,
  upperBound,
  type CarBatch,
  type CarSample,
  type F1State,
  type FeedEvent,
  type Markers,
  type PosBatch,
  type PosSample,
  type SessionMeta,
} from '@gapline/core';

export interface Keyframe {
  /** Number of events applied to produce `state`. */
  index: number;
  t: number;
  state: F1State;
}

export class Timeline {
  readonly events: FeedEvent[] = [];
  readonly car = new Map<string, CarSample[]>();
  readonly pos = new Map<string, PosSample[]>();
  private readonly keyframes: Keyframe[] = [{ index: 0, t: -Infinity, state: createState() }];
  private headState: F1State = createState();
  private lastT = -Infinity;
  meta?: SessionMeta;
  /** Computed on first use for complete (replay) timelines. */
  markers?: Markers;

  constructor(private readonly keyframeIntervalMs = 60_000) {}

  get head(): F1State {
    return this.headState;
  }

  /** First and last event time; telemetry is included. */
  get start(): number {
    let t = this.events[0]?.t ?? Infinity;
    for (const s of this.car.values()) t = Math.min(t, s[0]?.[0] ?? Infinity);
    for (const s of this.pos.values()) t = Math.min(t, s[0]?.[0] ?? Infinity);
    return Number.isFinite(t) ? t : 0;
  }

  get end(): number {
    let t = this.lastT;
    for (const s of this.car.values()) t = Math.max(t, s[s.length - 1]?.[0] ?? -Infinity);
    for (const s of this.pos.values()) t = Math.max(t, s[s.length - 1]?.[0] ?? -Infinity);
    return Number.isFinite(t) ? t : 0;
  }

  get hasCarData(): boolean {
    return this.car.size > 0;
  }

  get hasPositions(): boolean {
    return this.pos.size > 0;
  }

  /** Appends an event. Event times are clamped to be non-decreasing; telemetry is routed to tracks. */
  append(ev: FeedEvent): void {
    if (ev.topic === 'TelemetryCar') {
      appendSamples(this.car, ev.data as CarBatch);
      return;
    }
    if (ev.topic === 'TelemetryPos') {
      appendSamples(this.pos, ev.data as PosBatch);
      return;
    }
    const t = Math.max(ev.t, this.lastT);
    const e = t === ev.t ? ev : { ...ev, t };
    this.lastT = t;
    this.events.push(e);
    this.headState = applyEvent(this.headState, e);
    const last = this.keyframes[this.keyframes.length - 1]!;
    if (t - last.t >= this.keyframeIntervalMs) {
      this.keyframes.push({ index: this.events.length, t, state: this.headState });
    }
  }

  appendAll(events: Iterable<FeedEvent>): void {
    for (const ev of events) this.append(ev);
  }

  /** Index of the first event with time > t. */
  indexAfter(t: number): number {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid]!.t <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** State after applying every event with time <= t. */
  stateAt(t: number): F1State {
    let lo = 0;
    let hi = this.keyframes.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.keyframes[mid]!.t <= t) lo = mid;
      else hi = mid - 1;
    }
    const kf = this.keyframes[lo]!;
    let state = kf.state;
    for (let i = kf.index; i < this.events.length && this.events[i]!.t <= t; i++) {
      state = applyEvent(state, this.events[i]!);
    }
    return state;
  }

  /** Telemetry samples in (from, to] per driver. */
  telemetryBetween(from: number, to: number): { car: CarBatch; pos: PosBatch } {
    return { car: sliceTracks(this.car, from, to), pos: sliceTracks(this.pos, from, to) };
  }
}

function appendSamples<T extends [number, ...number[]]>(
  tracks: Map<string, T[]>,
  batch: Record<string, T[]>,
) {
  for (const [drv, samples] of Object.entries(batch)) {
    let track = tracks.get(drv);
    if (!track) tracks.set(drv, (track = []));
    for (const s of samples) {
      const last = track[track.length - 1];
      if (!last || s[0] > last[0]) track.push(s);
      else if (s[0] < last[0]) {
        // Rare out-of-order sample: insert in place.
        const i = upperBound(track, s[0]);
        if (track[i - 1]?.[0] !== s[0]) track.splice(i, 0, s);
      }
    }
  }
}

function sliceTracks<T extends [number, ...number[]]>(tracks: Map<string, T[]>, from: number, to: number) {
  const out: Record<string, T[]> = {};
  for (const [drv, track] of tracks) {
    const a = upperBound(track, from);
    const b = upperBound(track, to);
    if (b > a) out[drv] = track.slice(a, b);
  }
  return out;
}
