// Team radio clips: fetched from F1's static host and cached on disk. Only TeamRadio mp3 paths are
// accepted, so this cannot be used to fetch anything else.

import fs from 'node:fs/promises';
import path from 'node:path';
import { httpFetch } from '../http';

export const STATIC_BASE = 'https://livetiming.formula1.com/static/';
// Letters include accented ones: F1 names folders after the event, e.g. `São_Paulo_Grand_Prix`.
const SEGMENT = String.raw`[\p{L}\p{N}_-]+`;
const RADIO_PATH = new RegExp(String.raw`^\d{4}/${SEGMENT}/${SEGMENT}/TeamRadio/${SEGMENT}\.mp3$`, 'u');

export function isRadioPath(p: string): boolean {
  return RADIO_PATH.test(p);
}

export class ClipError extends Error {
  constructor(readonly status: number) {
    super(`upstream ${status}`);
  }
}

export class RadioClips {
  readonly dir: string;

  constructor(
    dataDir: string,
    private readonly token: () => string | undefined,
  ) {
    this.dir = path.join(dataDir, 'cache', 'radio');
  }

  /** Where a clip is cached; the path must have passed `isRadioPath`. */
  file(p: string): string {
    return path.join(this.dir, p);
  }

  /** The clip's mp3, from the cache or F1. Throws a ClipError when F1 does not have it. */
  async get(p: string): Promise<Buffer> {
    if (!isRadioPath(p)) throw new ClipError(400);
    const file = this.file(p);
    try {
      return await fs.readFile(file);
    } catch {
      // not cached yet
    }
    const t = this.token();
    const res = await httpFetch(STATIC_BASE + p, { headers: t ? { authorization: `Bearer ${t}` } : {} });
    if (!res.ok) throw new ClipError(res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buf);
    return buf;
  }
}
