// Keeps a connection to F1's live timing hub, turns it into a growing Timeline per session and
// records sessions that are in progress.

import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import {
  LIVE_SUBSCRIBE_TOPICS,
  metaFromSessionInfo,
  parseUtc,
  type FeedEvent,
  type LiveStatus,
  type SessionInfo,
} from '@f1dash/core';
import type { TokenStore } from '../auth/f1tv-token';
import type { Config } from '../config';
import type { Logger } from '../log';
import { httpFetch } from '../http';
import { STATIC_BASE } from '../radio/clips';
import { EventWriter, type SessionStore } from '../timeline/store';
import { Timeline } from '../timeline/timeline';
import { feedToEvents, subscribeResultToEvents } from './ingest';
import { SignalRClient } from './signalr';

export const LIVE_URL = 'https://livetiming.formula1.com/signalrcore';
/** How often F1's static SessionInfo is asked which session its live timing is on (ms). */
export const SESSION_CHECK_MS = 60_000;

/** The session F1's live timing is on, from its static SessionInfo (undefined if unreachable). */
export async function currentSessionKey(
  fetch: (url: string) => Promise<Pick<Response, 'ok' | 'text'>> = httpFetch,
): Promise<number | undefined> {
  const res = await fetch(`${STATIC_BASE}SessionInfo.json`);
  if (!res.ok) return undefined;
  const info = JSON.parse((await res.text()).replace(/^\uFEFF/, '')) as SessionInfo;
  return typeof info.Key === 'number' ? info.Key : undefined;
}

export interface LiveSource extends EventEmitter {
  readonly timeline: Timeline | undefined;
  readonly status: LiveStatus;
  /** Current time on F1's clock. */
  now(): number;
  start(): void;
  stop(): Promise<void>;
}

/** A session is on: the source is connected and F1 hasn't archived the session (it's over) yet. */
export function onAir(live: Pick<LiveSource, 'timeline' | 'status'> | undefined): boolean {
  const tl = live?.timeline;
  if (!live?.status.connected || !tl?.meta) return false;
  return tl.head.topics.SessionInfo?.ArchiveStatus?.Status !== 'Complete';
}

/** Estimates F1's clock from message timestamps: offset = median(local receive − feed timestamp). */
export class ClockSkew {
  private samples: number[] = [];
  private offset = 0;

  observe(feedT: number, localT = Date.now()): void {
    this.samples.push(localT - feedT);
    if (this.samples.length > 200) this.samples.shift();
    if (this.samples.length % 10 === 1 || this.samples.length < 10) {
      const sorted = [...this.samples].sort((a, b) => a - b);
      this.offset = sorted[sorted.length >> 1]!;
    }
  }

  now(localT = Date.now()): number {
    return localT - this.offset;
  }
}

export class Recorder {
  private writer?: EventWriter;
  /** Events written before the file is open wait for it. */
  private early: FeedEvent[] | undefined = [];
  private opening?: Promise<void>;
  private metaTimer?: NodeJS.Timeout;
  private first?: number;
  private last?: number;
  private sawStart = false;
  private sawEnd = false;
  private telemetry = false;

  constructor(
    private readonly store: SessionStore,
    private readonly timeline: Timeline,
    private readonly log: Logger,
  ) {}

  open(): Promise<void> {
    this.opening ??= this.openFile();
    return this.opening;
  }

  private async openFile(): Promise<void> {
    const meta = this.timeline.meta!;
    try {
      await fs.mkdir(this.store.sessionDir(meta.id), { recursive: true });
    } catch (err) {
      this.early = undefined;
      throw err;
    }
    this.writer = new EventWriter(this.store.eventsFile(meta.id, 'recording'));
    this.metaTimer = setInterval(() => void this.saveMeta(), 30_000);
    this.log.info({ session: meta.id, name: `${meta.meetingName} ${meta.sessionName}` }, 'recording session');
    const early = this.early ?? [];
    this.early = undefined;
    for (const ev of early) this.write(ev);
  }

  write(ev: FeedEvent): void {
    if (this.early) {
      this.early.push(ev);
      return;
    }
    if (!this.writer) return;
    this.writer.write(ev);
    this.first ??= ev.t;
    this.last = ev.t;
    if (ev.topic === 'TelemetryCar' || ev.topic === 'TelemetryPos') this.telemetry = true;
    if (ev.topic === 'SessionStatus') {
      const status = (ev.data as { Status?: string }).Status;
      if (status === 'Started' && !ev.full) this.sawStart = true;
      if (status === 'Finished' || status === 'Finalised' || status === 'Ends') this.sawEnd = true;
    }
  }

  private async saveMeta(): Promise<void> {
    const meta = this.timeline.meta;
    if (!meta || !this.writer) return;
    // A recording is complete if it saw the session go live and end, or started before it went live.
    const startedAt = this.timeline.head.derived.sessionStatusLog.find((s) => s.status === 'Started')?.t;
    const before = this.first !== undefined && startedAt !== undefined && this.first < startedAt;
    await this.store
      .updateSource(meta.id, meta, 'recording', {
        complete: (this.sawStart || before) && this.sawEnd,
        from: this.first,
        to: this.last,
        updatedAt: Date.now(),
        events: this.writer.count,
        telemetry: this.telemetry,
      })
      .catch((err: unknown) => this.log.warn({ err: String(err) }, 'saving recording meta failed'));
  }

  async close(): Promise<void> {
    await this.opening?.catch(() => {});
    this.early = undefined;
    clearInterval(this.metaTimer);
    await this.saveMeta();
    await this.writer?.close();
    this.writer = undefined;
  }
}

export class LiveService extends EventEmitter implements LiveSource {
  timeline: Timeline | undefined;
  status: LiveStatus = { connected: false, authenticated: false, topics: [] };
  private client?: SignalRClient;
  private recorder?: Recorder;
  private readonly skew = new ClockSkew();
  private stopped = false;
  private backoff = 1000;
  private reconnectTimer?: NodeJS.Timeout;
  private sessionCheck?: NodeJS.Timeout;
  private staticKey?: number;
  private sessionInfo?: SessionInfo;

  constructor(
    private readonly config: Config,
    private readonly store: SessionStore,
    private readonly log: Logger,
    private readonly tokens: Pick<TokenStore, 'get' | 'status'>,
  ) {
    super();
  }

  private readonly token = () => this.tokens.get();

  now(): number {
    return this.skew.now();
  }

  start(): void {
    this.stopped = false;
    void this.connect();
    clearInterval(this.sessionCheck);
    this.sessionCheck = setInterval(() => void this.checkSession(), SESSION_CHECK_MS);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.sessionCheck);
    this.client?.close();
    await this.recorder?.close();
  }

  /** Drops the current connection and reconnects (e.g. after the F1 TV token changed). */
  reconnect(): void {
    this.client?.close(new Error('reconnect requested'));
  }

  private setStatus(patch: Partial<LiveStatus>): void {
    this.status = { ...this.status, ...patch };
    this.emit('status', this.status);
  }

  private async connect(): Promise<void> {
    const token = this.token();
    const status = this.tokens.status();
    if (!token && status.present) {
      this.log.warn(
        { expiresAt: status.expiresAt && new Date(status.expiresAt).toISOString(), error: status.error },
        'F1 TV token expired or unusable; connecting without it (no car data or positions)',
      );
    }
    const client = new SignalRClient({
      url: LIVE_URL,
      transport: this.config.liveTransport,
      token: this.token,
      log: this.log,
    });
    this.client = client;
    client.on('invocation', (target: string, args: unknown[]) => {
      if (target === 'feed' && typeof args[0] === 'string') {
        this.onFeed(args[0], args[1], typeof args[2] === 'string' ? args[2] : undefined);
      }
    });
    client.once('close', (err?: Error) => {
      if (this.client !== client) return;
      this.setStatus({ connected: false, error: err?.message });
      this.scheduleReconnect();
    });
    try {
      await client.connect();
      const result = await client.invoke('Subscribe', [LIVE_SUBSCRIBE_TOPICS]);
      const topics = result && typeof result === 'object' ? Object.keys(result) : [];
      this.backoff = 1000;
      this.setStatus({
        connected: true,
        transport: client.transportKind,
        authenticated: Boolean(token),
        topics,
        error: undefined,
      });
      this.log.info({ transport: client.transportKind, topics: topics.length }, 'live feed subscribed');
      await this.onSnapshot(subscribeResultToEvents(result, Date.now()));
    } catch (err) {
      this.log.warn({ err: String(err) }, 'live feed connection failed');
      client.close(err as Error);
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => void this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 60_000);
  }

  private async onSnapshot(events: FeedEvent[]): Promise<void> {
    const info = events.find((e) => e.topic === 'SessionInfo')?.data as SessionInfo | undefined;
    if (info) this.sessionInfo = info;
    const t = events[0]?.t;
    if (t !== undefined) this.skew.observe(t);
    if (!this.timeline || this.timeline.meta?.key !== info?.Key) await this.rotate(info);
    for (const ev of events) this.ingest(ev);
  }

  private onFeed(topic: string, data: unknown, ts: string | undefined): void {
    const t = parseUtc(ts) ?? this.now();
    this.skew.observe(t);
    // Not broadcast: clients only need to hear about connection changes.
    this.status = { ...this.status, lastMessageAt: Date.now() };
    let events: FeedEvent[];
    try {
      events = feedToEvents(topic, data, t);
    } catch (err) {
      this.log.warn({ topic, err: String(err) }, 'could not decode feed message');
      return;
    }
    if (topic === 'SessionInfo') {
      const key = (data as SessionInfo | undefined)?.Key;
      if (key !== undefined && key !== this.timeline?.meta?.key) {
        // A new session started; resubscribe to get a clean full state for it.
        this.log.info({ key }, 'session changed');
        this.reconnect();
        return;
      }
    }
    for (const ev of events) this.ingest(ev);
  }

  /**
   * The hub says when a new session starts by sending its SessionInfo, but not always: F1 can
   * move its live timing on without a word to connections already open. Its static SessionInfo
   * says where it is; when that moves to a session other than ours, resubscribe (once for each).
   */
  private async checkSession(): Promise<void> {
    if (!this.status.connected || !this.timeline) return;
    const key = await currentSessionKey().catch(() => undefined);
    if (key === undefined || key === this.staticKey) return;
    this.staticKey = key;
    if (key !== this.timeline.meta?.key) {
      this.log.info({ key }, 'session changed (static SessionInfo)');
      this.reconnect();
    }
  }

  private ingest(ev: FeedEvent): void {
    const tl = this.timeline;
    if (!tl) return;
    tl.append(ev);
    this.recorder?.write(ev);
    this.emit('append', ev);
  }

  private async rotate(info: SessionInfo | undefined): Promise<void> {
    await this.recorder?.close();
    this.recorder = undefined;
    const tl = new Timeline();
    tl.meta = info ? metaFromSessionInfo(info) : undefined;
    this.timeline = tl;
    this.setStatus({ sessionKey: info?.Key });
    // Sessions F1 has finished archiving are already over; there is nothing new to record.
    if (tl.meta && info?.ArchiveStatus?.Status !== 'Complete') {
      this.recorder = new Recorder(this.store, tl, this.log);
      await this.recorder.open().catch((err: unknown) => {
        this.log.warn({ err: String(err) }, 'could not open recording');
        this.recorder = undefined;
      });
    }
    this.emit('timeline', tl);
  }
}
