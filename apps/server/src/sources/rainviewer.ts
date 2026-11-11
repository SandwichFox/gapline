// Precipitation radar frames from RainViewer (https://www.rainviewer.com/api.html, free, no key).
// The frame list updates every 10 minutes; cached briefly so open tabs share one lookup.

import type { RadarFrame, RadarResponse } from '@gapline/core';
import type { DiskCache } from '../cache/disk-cache';

const URL = process.env.RAINVIEWER_URL ?? 'https://api.rainviewer.com/public/weather-maps.json';
const HOST = 'https://tilecache.rainviewer.com';

interface RawFrame {
  time?: number;
  path?: string;
}

export interface RawRadar {
  generated?: number;
  host?: string;
  radar?: {
    past?: RawFrame[];
    nowcast?: RawFrame[];
  };
}

export function parseRadar(raw: RawRadar): RadarResponse {
  const host = raw.host || HOST;
  const frames: RadarFrame[] = [];
  for (const kind of ['past', 'nowcast'] as const) {
    for (const f of raw.radar?.[kind] ?? []) {
      if (typeof f.time === 'number' && typeof f.path === 'string' && f.path) {
        frames.push({ t: f.time * 1000, path: f.path, kind });
      }
    }
  }
  frames.sort((a, b) => a.t - b.t);
  const generated =
    typeof raw.generated === 'number' ? raw.generated * 1000 : (frames.at(-1)?.t ?? Date.now());
  return { generated, host, frames };
}

export class RainViewer {
  constructor(
    private readonly cache: DiskCache,
    private readonly url = URL,
  ) {}

  async radar(): Promise<RadarResponse> {
    return parseRadar(await this.cache.json<RawRadar>(this.url, 2 * 60_000));
  }
}
