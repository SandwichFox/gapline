// Finished transcripts, as JSON next to the clip in the radio cache. The raw recognition is kept
// so better corrections can be applied later without listening again.

import fs from 'node:fs/promises';
import path from 'node:path';

export interface Transcript {
  /** What the recogniser heard. */
  raw: string;
  /** Cleaned up; empty when nothing was said. */
  en: string;
  de?: string;
  model: string;
  at: number;
}

const MEMO = 2000;

export class TranscriptStore {
  /** Recently read or written, including clips without a transcript (null). */
  private readonly memo = new Map<string, Transcript | null>();

  constructor(private readonly dir: string) {}

  private file(p: string): string {
    return path.join(this.dir, p.replace(/\.mp3$/, '.json'));
  }

  private remember(p: string, t: Transcript | null): void {
    this.memo.delete(p);
    this.memo.set(p, t);
    if (this.memo.size > MEMO) this.memo.delete(this.memo.keys().next().value!);
  }

  async get(p: string): Promise<Transcript | undefined> {
    const known = this.memo.get(p);
    if (known !== undefined) return known ?? undefined;
    let t: Transcript | null = null;
    try {
      t = JSON.parse(await fs.readFile(this.file(p), 'utf8')) as Transcript;
    } catch {
      // none yet
    }
    // Only finished transcripts are final; a missing one may be written by another request.
    if (t) this.remember(p, t);
    return t ?? undefined;
  }

  async put(p: string, t: Transcript): Promise<void> {
    const file = this.file(p);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(`${file}.tmp`, JSON.stringify(t));
    await fs.rename(`${file}.tmp`, file);
    this.remember(p, t);
  }
}
