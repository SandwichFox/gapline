// Loads stored sessions into timelines for replay, picking the best available source.

import { trimToRun, type FeedEvent, type SessionMeta, type SourceName } from '@gapline/core';
import { DEMO_PRACTICE_ID, DEMO_QUALI_ID, generatePractice, generateQualifying } from '../cli/demo-sessions';
import { DEMO_ID, generateDemo } from '../cli/generate-demo';
import type { Logger } from '../log';
import { readEvents, type SessionStore, type StoredSession } from './store';
import { Timeline } from './timeline';

export class NotFoundError extends Error {}

/** Sources with full data, best first. Incomplete recordings rank below converted sessions. */
export function pickSource(stored: StoredSession): SourceName | undefined {
  const s = stored.sources;
  if (s['f1-archive']) return 'f1-archive';
  if (s.recording?.complete) return 'recording';
  if (s.openf1) return 'openf1';
  if (s.recording) return 'recording';
  if (s.jolpica) return 'jolpica';
  return undefined;
}

export type Preparer = (id: string) => Promise<void>;

/**
 * A stored session's events without what the feed carried besides it (a rehearsal the day before,
 * another session's start, hours after the end): see trimToRun.
 */
export function sessionEvents(events: FeedEvent[], meta: SessionMeta | undefined): FeedEvent[] {
  const start = meta?.start ? Date.parse(meta.start) : NaN;
  return trimToRun(events, Number.isFinite(start) ? start : undefined);
}

/**
 * The made-up demo sessions, which the overlay manager shows its examples from: built in memory
 * where they are not stored (`pnpm demo` stores them), so every server has them without listing
 * them among its replays.
 */
const DEMOS: Record<string, () => { meta: SessionMeta; events: FeedEvent[] }> = {
  [DEMO_ID]: () => generateDemo(),
  [DEMO_QUALI_ID]: generateQualifying,
  [DEMO_PRACTICE_ID]: () => generatePractice(),
};

export class ReplayService {
  private readonly cache = new Map<string, { at: number; tl: Promise<Timeline> }>();

  constructor(
    private readonly store: SessionStore,
    private readonly log: Logger,
    private readonly maxCached = 3,
    /** Downloads/converts a session that is not stored yet (set up by the sources layer). */
    public preparer?: Preparer,
  ) {}

  async load(id: string): Promise<Timeline> {
    const hit = this.cache.get(id);
    if (hit) {
      hit.at = Date.now();
      return hit.tl;
    }
    const tl = this.loadUncached(id);
    this.cache.set(id, { at: Date.now(), tl });
    tl.catch(() => this.cache.delete(id));
    this.evict();
    return tl;
  }

  invalidate(id: string): void {
    this.cache.delete(id);
  }

  /** Forgets every loaded replay: the next viewer reads it from disk again. */
  clear(): number {
    const n = this.cache.size;
    this.cache.clear();
    return n;
  }

  private async loadUncached(id: string): Promise<Timeline> {
    let stored = await this.store.readMeta(id);
    // A demo session not stored is made, never fetched.
    const demo = DEMOS[id];
    if ((!stored || !pickSource(stored)) && demo) {
      const { meta, events } = demo();
      const tl = new Timeline();
      tl.meta = meta;
      tl.appendAll(events);
      return tl;
    }
    if ((!stored || !pickSource(stored)) && this.preparer) {
      await this.preparer(id);
      stored = await this.store.readMeta(id);
    }
    const source = stored && pickSource(stored);
    if (!stored || !source) throw new NotFoundError(`session ${id} is not available`);
    const started = performance.now();
    const events = sessionEvents(await readEvents(this.store.eventsFile(id, source)), stored.meta);
    const tl = new Timeline();
    tl.meta = stored.meta;
    tl.appendAll(events);
    this.log.info(
      { id, source, events: tl.events.length, ms: Math.round(performance.now() - started) },
      'replay loaded',
    );
    // Recordings still being written must be re-read next time.
    if (source === 'recording' && !stored.sources.recording?.complete)
      setTimeout(() => this.invalidate(id), 60_000);
    return tl;
  }

  private evict(): void {
    while (this.cache.size > this.maxCached) {
      let oldest: string | undefined;
      let at = Infinity;
      for (const [k, v] of this.cache) if (v.at < at) [oldest, at] = [k, v.at];
      if (oldest === undefined) return;
      this.cache.delete(oldest);
    }
  }
}
