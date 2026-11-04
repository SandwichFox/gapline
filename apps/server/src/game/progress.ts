// The player's progress across game sessions: a summary of each stored game session, worked out
// once (from the session's recording, when it was last written) and kept in DATA_DIR/game, so the
// page stays quick however many sessions there are.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isGameSession,
  summarizeGameSession,
  type GameProgressResponse,
  type GameSessionSummary,
} from '@gapline/core';
import type { Logger } from '../log';
import type { ReplayService } from '../timeline/replays';
import type { SessionStore } from '../timeline/store';

/** Sessions worked out per request; a long history is taken in steps, the page asks again. */
const PER_REQUEST = 4;

interface Entry {
  /** When the recording was last written: the summary is made again after that. */
  updatedAt: number;
  /** Null for a session without a player car. */
  summary: GameSessionSummary | null;
}

export class GameProgress {
  private readonly file: string;
  private entries = new Map<string, Entry>();
  private loaded = false;
  /** One request at a time works through the sessions. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    dataDir: string,
    private readonly store: SessionStore,
    private readonly replays: Pick<ReplayService, 'load'>,
    private readonly log: Logger,
  ) {
    this.file = path.join(dataDir, 'game', 'progress.json');
  }

  /** The summaries of the stored game sessions; the one being played now is left out. */
  get(liveId?: string): Promise<GameProgressResponse> {
    const run = this.queue.then(() => this.collect(liveId));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async collect(liveId?: string): Promise<GameProgressResponse> {
    if (!this.loaded) {
      this.loaded = true;
      try {
        const saved = JSON.parse(await fs.readFile(this.file, 'utf8')) as Record<string, Entry>;
        this.entries = new Map(Object.entries(saved));
      } catch {
        // none yet
      }
    }
    const stored = (await this.store.list()).filter(
      (s) => isGameSession(s.meta.id) && s.sources.recording && s.meta.id !== liveId,
    );
    let changed = false;
    for (const id of this.entries.keys())
      if (!stored.some((s) => s.meta.id === id)) changed = this.entries.delete(id) || changed;

    let worked = 0;
    let pending = 0;
    for (const s of stored) {
      const updatedAt = s.sources.recording!.updatedAt;
      if (this.entries.get(s.meta.id)?.updatedAt === updatedAt) continue;
      if (worked >= PER_REQUEST) {
        pending++;
        continue;
      }
      worked++;
      try {
        const tl = await this.replays.load(s.meta.id);
        const summary = summarizeGameSession(tl.meta ?? s.meta, tl.head) ?? null;
        this.entries.set(s.meta.id, { updatedAt, summary });
        changed = true;
      } catch (err) {
        // Left for the next request; one broken recording doesn't hold the rest back.
        this.log.warn({ session: s.meta.id, err: String(err) }, 'could not summarise the game session');
        pending++;
      }
    }
    if (changed) await this.save();
    const sessions = stored.flatMap((s) => this.entries.get(s.meta.id)?.summary ?? []);
    return { sessions, pending };
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(Object.fromEntries(this.entries)));
    await fs.rename(tmp, this.file);
  }
}
