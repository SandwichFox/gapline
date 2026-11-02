// The track's outline for game sessions, learned from where the cars drive: the game reports each
// car's distance around the lap and its position, so binning positions by distance traces the
// circuit after a lap or so of any car. Outlines are kept per track, so the next session at the
// same track has its map at once.

import fs from 'node:fs/promises';
import path from 'node:path';
import type { GameTrack } from '@gapline/core';

const BIN_M = 5;

export class TrackLearner {
  private readonly sums: Float64Array;
  private readonly counts: Uint32Array;
  private filled = 0;

  constructor(readonly length: number) {
    const bins = Math.max(1, Math.ceil(length / BIN_M));
    this.sums = new Float64Array(bins * 2);
    this.counts = new Uint32Array(bins);
  }

  /** A car `distance` metres into the lap at (x, y). The first samples of each bin are enough. */
  add(distance: number, x: number, y: number): void {
    if (!(distance >= 0 && distance < this.length)) return;
    const b = Math.floor(distance / BIN_M);
    const n = this.counts[b]!;
    if (n >= 20) return;
    if (n === 0) this.filled++;
    this.counts[b] = n + 1;
    this.sums[b * 2] = this.sums[b * 2]! + x;
    this.sums[b * 2 + 1] = this.sums[b * 2 + 1]! + y;
  }

  /** Share of the lap covered so far. */
  get coverage(): number {
    return this.filled / this.counts.length;
  }

  /** The bins seen so far: their place in the lap (fraction) and position. */
  line(): { f: number[]; x: number[]; y: number[] } {
    const f: number[] = [];
    const x: number[] = [];
    const y: number[] = [];
    for (let b = 0; b < this.counts.length; b++) {
      const n = this.counts[b]!;
      if (!n) continue;
      f.push(Math.min(1, ((b + 0.5) * BIN_M) / this.length));
      x.push(this.sums[b * 2]! / n);
      y.push(this.sums[b * 2 + 1]! / n);
    }
    return { f, x, y };
  }

  /** The outline from the line round the lap; gaps are bridged straight. */
  outline(): { X: number[]; Y: number[] } {
    const n = this.counts.length;
    const known: number[] = [];
    for (let b = 0; b < n; b++) if (this.counts[b]) known.push(b);
    const X: number[] = [];
    const Y: number[] = [];
    if (!known.length) return { X, Y };
    const at = (b: number) => [this.sums[b * 2]! / this.counts[b]!, this.sums[b * 2 + 1]! / this.counts[b]!];
    for (let b = 0; b < n; b++) {
      if (this.counts[b]) {
        const [x, y] = at(b);
        X.push(Math.round(x!));
        Y.push(Math.round(y!));
        continue;
      }
      // Between the known bins before and after (round the lap).
      const after = known.find((k) => k > b) ?? known[0]! + n;
      const before = [...known].reverse().find((k) => k < b) ?? known[known.length - 1]! - n;
      const f = (b - before) / (after - before);
      const [x0, y0] = at((before + n) % n);
      const [x1, y1] = at(after % n);
      X.push(Math.round(x0! + (x1! - x0!) * f));
      Y.push(Math.round(y0! + (y1! - y0!) * f));
    }
    return { X, Y };
  }
}

/** Learned outlines on disk, per track and length (layouts of one track differ in length). */
export class TrackStore {
  constructor(private readonly dir: string) {}

  private file(trackId: number, length: number) {
    return path.join(this.dir, `${trackId}-${length}.json`);
  }

  async load(trackId: number, length: number): Promise<GameTrack | undefined> {
    try {
      return JSON.parse(await fs.readFile(this.file(trackId, length), 'utf8')) as GameTrack;
    } catch {
      return undefined;
    }
  }

  /**
   * Stores a track. One without a fit to the real circuit keeps the fit already stored: the game
   * draws a track the same way every time, so a fit, once made, holds for every session there.
   */
  async save(track: GameTrack): Promise<void> {
    if (track.TrackId === undefined || !track.Length) return;
    const fit = track.Circuit ?? (await this.load(track.TrackId, track.Length))?.Circuit;
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(
      this.file(track.TrackId, track.Length),
      JSON.stringify(fit ? { ...track, Circuit: fit } : track),
    );
  }
}
