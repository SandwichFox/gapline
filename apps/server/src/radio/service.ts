// Team radio as text: every clip of the live session (in `live` mode) and the clips someone asks
// for are transcribed one after the other, cleaned up, translated and stored next to the clip.

import {
  cleanTranscript,
  fixTranslation,
  forTranslation,
  fromTranslation,
  radioNames,
  selectTeamRadio,
  splitSentences,
  type RadioTranscribeStatus,
  type RadioTranscriptItem,
} from '@gapline/core';
import type { LiveSource } from '../live/live-service';
import type { Logger } from '../log';
import { isRadioPath, type RadioClips } from './clips';
import type { RadioEngineLike } from './engine';
import { RadioQueue, type RadioJob, type RadioPriority } from './queue';
import type { TranscriptStore } from './transcripts';

export type RadioMode = 'off' | 'demand' | 'live';

const CHECK_MS = 2000;
/** Repeated failures are logged once per this interval. */
const LOG_EVERY_MS = 10 * 60_000;

export class RadioService {
  private readonly queue = new RadioQueue();
  private readonly failed = new Set<string>();
  private readonly seen = new Set<string>();
  private running?: string;
  private busy = false;
  private timer?: NodeJS.Timeout;
  private lastLogged = new Map<string, number>();

  constructor(
    private readonly opts: {
      mode: RadioMode;
      clips: RadioClips;
      store: TranscriptStore;
      /** Undefined when the speech packages are not installed. */
      engine?: RadioEngineLike;
      translate: boolean;
      model: string;
      log: Logger;
    },
  ) {}

  get status(): RadioTranscribeStatus {
    if (this.opts.mode === 'off') return 'off';
    if (!this.opts.engine) return 'unavailable';
    return this.opts.mode;
  }

  /** In `live` mode, queues every new clip of the live session. */
  attach(live: LiveSource): void {
    if (this.status !== 'live') return;
    const check = () => {
      const state = live.timeline?.head;
      const base = state?.topics.SessionInfo?.Path;
      if (!state || !base) return;
      const fresh = selectTeamRadio(state)
        .map((c) => base + c.path)
        .filter((p) => isRadioPath(p) && !this.seen.has(p));
      if (!fresh.length) return;
      if (this.seen.size > 5000) this.seen.clear();
      for (const p of fresh) this.seen.add(p);
      void this.request(fresh, radioNames(state.topics.DriverList), 'live');
    };
    live.on('append', () => {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        check();
      }, CHECK_MS);
    });
    check();
  }

  async items(paths: readonly string[]): Promise<Record<string, RadioTranscriptItem>> {
    const out: Record<string, RadioTranscriptItem> = {};
    for (const p of paths) {
      const t = await this.opts.store.get(p);
      if (t) out[p] = { state: 'done', en: t.en, ...(t.de !== undefined ? { de: t.de } : {}) };
      else if (this.running === p || this.queue.has(p)) out[p] = { state: 'pending' };
      else if (this.failed.has(p)) out[p] = { state: 'failed' };
    }
    return out;
  }

  /** Queues clips without a transcript, the most urgent first. */
  async request(
    paths: readonly string[],
    names: string[],
    priority: RadioPriority = 'demand',
  ): Promise<void> {
    if (this.status === 'off' || this.status === 'unavailable') return;
    const todo: string[] = [];
    for (const p of paths) {
      if (!isRadioPath(p) || this.running === p || this.failed.has(p)) continue;
      if (await this.opts.store.get(p)) continue;
      todo.push(p);
    }
    if (!todo.length) return;
    this.queue.push(todo, names, priority);
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let job = this.queue.shift(); job; job = this.queue.shift()) {
        this.running = job.path;
        try {
          await this.transcribe(job);
        } catch (e) {
          this.failed.add(job.path);
          this.warn((e as Error).message, job.path);
        }
      }
    } finally {
      this.running = undefined;
      this.busy = false;
    }
  }

  private async transcribe(job: RadioJob): Promise<void> {
    const { clips, engine, store, translate, model } = this.opts;
    const t0 = performance.now();
    const mp3 = await clips.get(job.path);
    const t1 = performance.now();
    const raw = await engine!.transcribe(new Uint8Array(mp3));
    const en = cleanTranscript(raw, job.names);
    const t2 = performance.now();
    const de = en && translate ? await this.translate(en) : undefined;
    const t3 = performance.now();
    await store.put(job.path, { raw, en, ...(de !== undefined ? { de } : {}), model, at: Date.now() });
    const ms = (a: number, b: number) => Math.round(b - a);
    this.opts.log.debug(
      { path: job.path, fetchMs: ms(t0, t1), asrMs: ms(t1, t2), mtMs: ms(t2, t3) },
      'radio transcribed',
    );
  }

  /** English to German, a sentence at a time, each put the way the translation model gets right. */
  private async translate(en: string): Promise<string> {
    const sentences = splitSentences(en).map(forTranslation);
    const de = await this.opts.engine!.translate(sentences);
    return fixTranslation(de.map((s, i) => fromTranslation(s, sentences[i])).join(' '));
  }

  private warn(error: string, path: string): void {
    const now = Date.now();
    if (now - (this.lastLogged.get(error) ?? 0) < LOG_EVERY_MS) return;
    this.lastLogged.set(error, now);
    this.opts.log.warn({ err: error, path }, 'radio transcription failed');
  }

  stop(): void {
    clearTimeout(this.timer);
    this.queue.clear();
  }
}
