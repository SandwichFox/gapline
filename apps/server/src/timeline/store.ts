// On-disk sessions: data/sessions/<id>/{meta.json, <source>.ndjson.gz}.
// Event files are gzip NDJSON, one FeedEvent per line. Recordings append gzip members and flush
// periodically, so a crash loses at most a few seconds and the file stays readable.

import { createReadStream, createWriteStream, type WriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { constants as zc, createGunzip, createGzip, type Gzip } from 'node:zlib';
import type { FeedEvent, SessionMeta, SourceName } from '@gapline/core';

export interface SourceInfo {
  /** Covers the whole session (recordings: saw the start and the end). */
  complete: boolean;
  from?: number;
  to?: number;
  updatedAt: number;
  events?: number;
  /** Car telemetry and positions are included. */
  telemetry?: boolean;
}

export interface StoredSession {
  meta: SessionMeta;
  sources: Partial<Record<SourceName, SourceInfo>>;
}

export class SessionStore {
  constructor(readonly dir: string) {}

  sessionDir(id: string): string {
    if (!/^[\w-]+$/.test(id)) throw new Error(`invalid session id: ${id}`);
    return path.join(this.dir, 'sessions', id);
  }

  eventsFile(id: string, source: SourceName): string {
    return path.join(this.sessionDir(id), `${source}.ndjson.gz`);
  }

  async readMeta(id: string): Promise<StoredSession | undefined> {
    try {
      return JSON.parse(
        await fs.readFile(path.join(this.sessionDir(id), 'meta.json'), 'utf8'),
      ) as StoredSession;
    } catch {
      return undefined;
    }
  }

  async writeMeta(id: string, stored: StoredSession): Promise<void> {
    const dir = this.sessionDir(id);
    await fs.mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `meta.json.${process.pid}.tmp`);
    await fs.writeFile(tmp, JSON.stringify(stored, null, 2));
    await fs.rename(tmp, path.join(dir, 'meta.json'));
  }

  async updateSource(id: string, meta: SessionMeta, source: SourceName, info: SourceInfo): Promise<void> {
    const stored = (await this.readMeta(id)) ?? { meta, sources: {} };
    stored.meta = { ...stored.meta, ...meta };
    stored.sources[source] = info;
    await this.writeMeta(id, stored);
  }

  async list(): Promise<StoredSession[]> {
    let ids: string[];
    try {
      ids = await fs.readdir(path.join(this.dir, 'sessions'));
    } catch {
      return [];
    }
    const out: StoredSession[] = [];
    for (const id of ids) {
      const m = await this.readMeta(id);
      if (m) out.push(m);
    }
    return out;
  }

  /** Removes a stored session with all its sources; false if there was none. */
  async remove(id: string): Promise<boolean> {
    const dir = this.sessionDir(id);
    if (!(await this.readMeta(id))) return false;
    await fs.rm(dir, { recursive: true, force: true });
    return true;
  }

  async has(id: string, source: SourceName): Promise<boolean> {
    try {
      await fs.access(this.eventsFile(id, source));
      return true;
    } catch {
      return false;
    }
  }
}

/** Reads all events of a file. A truncated tail (e.g. after a crash) is ignored. */
export async function readEvents(file: string): Promise<FeedEvent[]> {
  const events: FeedEvent[] = [];
  const gunzip = createGunzip();
  const input = createReadStream(file).pipe(gunzip);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line) continue;
      try {
        events.push(JSON.parse(line) as FeedEvent);
      } catch {
        // partial last line
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'Z_BUF_ERROR') throw err;
  }
  return events;
}

export async function writeEvents(file: string, events: Iterable<FeedEvent>): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const writer = new EventWriter(tmp, false);
  for (const ev of events) writer.write(ev);
  await writer.close();
  await fs.rename(tmp, file);
}

export class EventWriter {
  private readonly gzip: Gzip;
  private readonly out: WriteStream;
  private flushTimer?: NodeJS.Timeout;
  count = 0;

  constructor(file: string, append = true) {
    this.gzip = createGzip({ level: 6 });
    this.out = createWriteStream(file, { flags: append ? 'a' : 'w' });
    this.gzip.pipe(this.out);
    if (append) this.flushTimer = setInterval(() => this.gzip.flush(zc.Z_SYNC_FLUSH), 5000);
  }

  write(ev: FeedEvent): void {
    this.gzip.write(JSON.stringify(ev) + '\n');
    this.count++;
  }

  close(): Promise<void> {
    clearInterval(this.flushTimer);
    return new Promise((resolve, reject) => {
      this.out.once('finish', resolve);
      this.out.once('error', reject);
      this.gzip.end();
    });
  }
}
