// Plays a stored session into a growing timeline in real time, as if it were live.
// Used for development, demos and end-to-end tests (LIVE_SOURCE=simulate:<session id>).

import { EventEmitter } from 'node:events';
import type { FeedEvent, LiveStatus } from '@gapline/core';
import type { Logger } from '../log';
import { pickSource, sessionEvents } from '../timeline/replays';
import { readEvents, type SessionStore } from '../timeline/store';
import { Timeline } from '../timeline/timeline';
import type { LiveSource } from './live-service';

export class SimulatedLive extends EventEmitter implements LiveSource {
  timeline: Timeline | undefined;
  status: LiveStatus = { connected: false, authenticated: false, topics: [] };
  private events: FeedEvent[] = [];
  private index = 0;
  private simStart = 0;
  private wallStart = 0;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly store: SessionStore,
    private readonly sessionId: string,
    private readonly speed: number,
    private readonly log: Logger,
    /** Start this many ms before the session goes live. */
    private readonly leadMs = 60_000,
  ) {
    super();
  }

  now(): number {
    return this.simStart + (Date.now() - this.wallStart) * this.speed;
  }

  start(): void {
    void this.load().catch((err: unknown) => {
      this.status = { ...this.status, connected: false, error: String(err) };
      this.emit('status', this.status);
      this.log.error({ err: String(err) }, 'simulation failed to load');
    });
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
  }

  private async load(): Promise<void> {
    const stored = await this.store.readMeta(this.sessionId);
    const source = stored && pickSource(stored);
    if (!stored || !source) throw new Error(`session ${this.sessionId} is not stored`);
    this.events = sessionEvents(await readEvents(this.store.eventsFile(this.sessionId, source)), stored.meta);
    const probe = new Timeline();
    probe.appendAll(this.events);
    const started = probe.head.derived.sessionStatusLog.find((s) => s.status === 'Started')?.t;
    this.log.info({ id: this.sessionId, source, events: this.events.length }, 'simulating live session');
    this.restart(started !== undefined ? started - this.leadMs : (this.events[0]?.t ?? 0), stored);
  }

  private restart(from: number, stored: { meta: Timeline['meta'] }): void {
    clearInterval(this.timer);
    const tl = new Timeline();
    tl.meta = stored.meta;
    this.timeline = tl;
    this.simStart = from;
    this.wallStart = Date.now();
    // Everything before the start point arrives at once, like a subscribe snapshot.
    this.index = 0;
    while (this.index < this.events.length && this.events[this.index]!.t <= from)
      tl.append(this.events[this.index++]!);
    this.status = {
      connected: true,
      authenticated: false,
      topics: [...new Set(this.events.map((e) => e.topic))],
      sessionKey: stored.meta?.key,
    };
    this.emit('status', this.status);
    this.emit('timeline', tl);
    this.timer = setInterval(() => {
      const now = this.now();
      while (this.index < this.events.length && this.events[this.index]!.t <= now) {
        const ev = this.events[this.index++]!;
        tl.append(ev);
        this.emit('append', ev);
      }
      if (this.index >= this.events.length) this.restart(from, stored); // loop
    }, 200);
  }
}
