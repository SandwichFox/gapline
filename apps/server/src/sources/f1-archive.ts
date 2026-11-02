// F1's own session archive (livetiming.formula1.com/static). As of late 2026 it answers 401 to
// anonymous requests; with an F1 TV token it may be available again. Availability is probed and
// the source is skipped when it is not reachable.

import {
  LIVE_SUBSCRIBE_TOPICS,
  parseUtc,
  sessionKind,
  trackLocalToUtc,
  type FeedEvent,
  type SessionMeta,
} from '@gapline/core';
import type { DiskCache } from '../cache/disk-cache';
import { httpFetch, HttpError } from '../http';
import { STATIC_BASE } from '../radio/clips';
import { feedToEvents } from '../live/ingest';
import type { Logger } from '../log';

export interface ArchiveSession {
  Key: number;
  Type: string;
  Name: string;
  StartDate: string;
  EndDate: string;
  GmtOffset: string;
  Path: string;
}

export interface ArchiveMeeting {
  Key: number;
  Name: string;
  OfficialName?: string;
  Location?: string;
  Country?: { Code?: string; Name?: string };
  Circuit?: { Key?: number; ShortName?: string };
  Sessions: ArchiveSession[];
}

/** First season in the archive's yearly indexes. */
export const FIRST_ARCHIVE_YEAR = 2018;

export function archiveSessionMeta(meeting: ArchiveMeeting, s: ArchiveSession, year: number): SessionMeta {
  return {
    id: String(s.Key),
    key: s.Key,
    year,
    meetingKey: meeting.Key,
    meetingName: meeting.Name,
    officialName: meeting.OfficialName,
    sessionName: s.Name,
    sessionType: s.Type,
    kind: sessionKind(s.Type, s.Name),
    circuitKey: meeting.Circuit?.Key,
    circuitName: meeting.Circuit?.ShortName,
    country: meeting.Country?.Name,
    countryCode: meeting.Country?.Code,
    location: meeting.Location,
    start: trackLocalToUtc(s.StartDate, s.GmtOffset),
    end: trackLocalToUtc(s.EndDate, s.GmtOffset),
    gmtOffset: s.GmtOffset,
    path: s.Path,
  };
}

/** Parses a `.jsonStream` file: lines of `HH:MM:SS.mmm{json}` relative to the stream start. */
export function parseJsonStream(text: string): { offset: number; data: unknown }[] {
  const out: { offset: number; data: unknown }[] = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})(.*)$/.exec(raw.trim());
    if (!m) continue;
    const offset = ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]);
    const body = m[5]!;
    try {
      out.push({
        offset,
        data: body.startsWith('"') || body.startsWith('{') || body.startsWith('[') ? JSON.parse(body) : body,
      });
    } catch {
      // skip malformed line
    }
  }
  return out;
}

/** Stream start in UTC, from Heartbeat lines that carry both an offset and an absolute time. */
export function streamBase(heartbeats: { offset: number; data: unknown }[]): number | undefined {
  const bases = heartbeats
    .map((h) => {
      const utc = parseUtc((h.data as { Utc?: string })?.Utc);
      return utc === undefined ? undefined : utc - h.offset;
    })
    .filter((b): b is number => b !== undefined)
    .sort((a, b) => a - b);
  return bases.length ? bases[bases.length >> 1] : undefined;
}

export class F1Archive {
  available?: boolean;
  private probedAt = 0;

  constructor(
    private readonly cache: DiskCache,
    private readonly token: () => string | undefined,
    private readonly log: Logger,
  ) {}

  private headers(): Record<string, string> {
    const t = this.token();
    return t ? { authorization: `Bearer ${t}` } : {};
  }

  private async text(path: string): Promise<string> {
    const res = await httpFetch(STATIC_BASE + path, { headers: this.headers() });
    if (!res.ok) throw new HttpError(res.status, STATIC_BASE + path);
    return res.text();
  }

  /** Checks (at most every 30 min) whether the archive answers. */
  async probe(force = false): Promise<boolean> {
    if (!force && this.available !== undefined && Date.now() - this.probedAt < 30 * 60_000)
      return this.available;
    this.probedAt = Date.now();
    try {
      const res = await httpFetch(`${STATIC_BASE}${new Date().getUTCFullYear()}/Index.json`, {
        headers: this.headers(),
      });
      await res.arrayBuffer();
      this.available = res.ok;
    } catch {
      this.available = false;
    }
    this.log.info({ available: this.available }, 'F1 archive probe');
    return this.available;
  }

  async meetings(year: number): Promise<ArchiveMeeting[]> {
    if (!(await this.probe())) return [];
    const index = await this.cache.wrap(
      `f1archive:${year}`,
      3600_000,
      async () =>
        JSON.parse((await this.text(`${year}/Index.json`)).replace(/^\uFEFF/, '')) as {
          Meetings?: ArchiveMeeting[];
        },
    );
    return index.Meetings ?? [];
  }

  /** Looks a session key up in the yearly indexes, newest season first. */
  async findSession(key: number, fromYear = new Date().getUTCFullYear()): Promise<SessionMeta | undefined> {
    for (let year = fromYear; year >= FIRST_ARCHIVE_YEAR; year--) {
      let meetings: ArchiveMeeting[];
      try {
        meetings = await this.meetings(year);
      } catch (err) {
        this.log.debug({ year, err: String(err) }, 'archive index unavailable');
        continue;
      }
      for (const m of meetings) {
        const s = m.Sessions?.find((x) => x.Key === key);
        if (s?.Path) return archiveSessionMeta(m, s, year);
      }
    }
    return undefined;
  }

  async fetchSession(path: string, progress?: (done: number, total: number) => void): Promise<FeedEvent[]> {
    const index = JSON.parse((await this.text(`${path}Index.json`)).replace(/^\uFEFF/, '')) as {
      Feeds?: Record<string, { StreamPath?: string }>;
    };
    const feeds = Object.entries(index.Feeds ?? {}).filter(
      ([topic, f]) => f.StreamPath && LIVE_SUBSCRIBE_TOPICS.includes(topic),
    );
    const streams = new Map<string, { offset: number; data: unknown }[]>();
    let done = 0;
    for (const [topic, f] of feeds) {
      streams.set(topic, parseJsonStream(await this.text(path + f.StreamPath)));
      progress?.(++done, feeds.length);
    }
    const base = streamBase(streams.get('Heartbeat') ?? []);
    if (base === undefined) throw new Error('archive session has no heartbeat to anchor its times');
    const events: FeedEvent[] = [];
    for (const [topic, lines] of streams) {
      lines.forEach((line, i) => events.push(...feedToEvents(topic, line.data, base + line.offset, i === 0)));
    }
    return events.sort((a, b) => a.t - b.t);
  }
}
