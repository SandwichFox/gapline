// Downloading and converting sessions into stored timelines, one job per session.

import type { PrepareStatus } from '@gapline/core';
import type { Logger } from '../log';
import { pickSource } from '../timeline/replays';
import { writeEvents, type SessionStore } from '../timeline/store';
import type { F1Archive } from './f1-archive';
import { lapModeEvents, parseJolpicaSessionId, type Jolpica } from './jolpica';
import { OpenF1LockedError, openf1Events, type OpenF1 } from './openf1';

export class Preparer {
  private readonly jobs = new Map<string, { status: PrepareStatus; promise: Promise<void> }>();
  private readonly failures = new Map<string, PrepareStatus>();

  constructor(
    private readonly store: SessionStore,
    private readonly openf1: OpenF1,
    private readonly jolpica: Jolpica,
    private readonly archive: F1Archive,
    private readonly log: Logger,
  ) {}

  async status(id: string): Promise<PrepareStatus> {
    const job = this.jobs.get(id);
    if (job) return job.status;
    const stored = await this.store.readMeta(id);
    const source = stored && pickSource(stored);
    if (source)
      return { id, state: 'ready', partial: source === 'recording' && !stored.sources.recording?.complete };
    return this.failures.get(id) ?? { id, state: 'missing' };
  }

  /** Starts (or joins) preparation; resolves when the session is stored. */
  prepare(id: string): Promise<void> {
    const existing = this.jobs.get(id);
    if (existing) return existing.promise;
    const status: PrepareStatus = { id, state: 'preparing', step: 'starting' };
    const progress = (step: string, done: number, total: number) =>
      Object.assign(status, { step, done, total });
    const promise = this.run(id, progress)
      .then(() => {
        this.failures.delete(id);
      })
      .catch((err: unknown) => {
        const locked = err instanceof OpenF1LockedError;
        if (!locked) this.log.warn({ id, err: String(err) }, 'prepare failed');
        this.failures.set(id, {
          id,
          state: 'error',
          error: String((err as Error).message ?? err),
          code: locked ? 'openf1-locked' : 'failed',
        });
        throw err;
      })
      .finally(() => this.jobs.delete(id));
    this.jobs.set(id, { status, promise });
    promise.catch(() => {});
    return promise;
  }

  private async run(
    id: string,
    progress: (step: string, done: number, total: number) => void,
  ): Promise<void> {
    const lap = parseJolpicaSessionId(id);
    if (lap) {
      progress('results', 0, 1);
      const race = await this.jolpica.results(lap.year, lap.round);
      if (!race?.Results?.length) throw new Error('no results for this race yet');
      const laps = await this.jolpica.laps(lap.year, lap.round, (d, t) => progress('laps', d, t));
      if (!laps.length) throw new Error('no lap data for this race');
      progress('pit stops', 0, 1);
      const pits = await this.jolpica.pitStops(lap.year, lap.round);
      const { meta, events } = lapModeEvents(race, laps, pits);
      await writeEvents(this.store.eventsFile(id, 'jolpica'), events);
      await this.store.updateSource(id, meta, 'jolpica', {
        complete: true,
        from: events[0]?.t,
        to: events.at(-1)?.t,
        updatedAt: Date.now(),
        events: events.length,
      });
      return;
    }

    const key = Number(id);
    if (!Number.isInteger(key)) throw new Error(`unknown session id ${id}`);
    const stored = await this.store.readMeta(id);

    if (await this.archive.probe()) {
      try {
        progress('archive index', 0, 1);
        const found = stored?.meta.path ? undefined : await this.archive.findSession(key);
        const meta = found ?? stored?.meta;
        if (meta?.path) {
          const events = await this.archive.fetchSession(meta.path, (d, t) => progress('archive', d, t));
          await writeEvents(this.store.eventsFile(id, 'f1-archive'), events);
          await this.store.updateSource(id, meta, 'f1-archive', {
            complete: true,
            from: events[0]?.t,
            to: events.at(-1)?.t,
            updatedAt: Date.now(),
            events: events.length,
            telemetry: events.some((e) => e.topic === 'TelemetryCar'),
          });
          return;
        }
      } catch (err) {
        this.log.warn({ id, err: String(err) }, 'archive download failed; trying OpenF1');
      }
    }

    const bundle = await this.openf1.fetchSession(key, { telemetry: true, progress });
    progress('converting', 0, 1);
    const { meta, events } = openf1Events(bundle);
    await writeEvents(this.store.eventsFile(id, 'openf1'), events);
    await this.store.updateSource(id, meta, 'openf1', {
      complete: true,
      from: events[0]?.t,
      to: events.at(-1)?.t,
      updatedAt: Date.now(),
      events: events.length,
      telemetry: events.some((e) => e.topic === 'TelemetryCar'),
    });
  }
}
