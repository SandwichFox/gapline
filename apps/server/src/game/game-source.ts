// Telemetry from the F1 25 game as a live source: the game sends UDP packets while it runs, each
// session (session UID) becomes a timeline like a live session's, and is recorded so it can be
// replayed. Clients join it with `join-game`; everything else (dashboard, overlays, replays) works
// as for F1's live timing.

import dgram from 'node:dgram';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FeedEvent, LiveStatus, SessionMeta } from '@gapline/core';
import { Recorder, type LiveSource } from '../live/live-service';
import type { DiskCache } from '../cache/disk-cache';
import type { Logger } from '../log';
import { getCircuit } from '../sources/multiviewer';
import type { SessionStore } from '../timeline/store';
import { Timeline } from '../timeline/timeline';
import { GameSession, type GameSessionOptions, type RealCircuit } from './mapper';
import { decodePacket, readHeader, sessionIdOf } from './packets';
import { TRACKS } from './constants';
import { PACKET_FORMAT } from './spec';
import type { TrackStore } from './track';

const FLUSH_MS = 250;
/** Without packets for this long the game counts as gone (paused menus still send). */
const QUIET_MS = 5_000;
/**
 * One game at a time: while the game followed sends, another game's packets (another session) are
 * ignored; it takes over once the first has been quiet this long (a new session, a restart).
 */
const HOLD_MS = 3_000;

export interface GameSourceOptions {
  host: string;
  port: number;
  capture?: string;
  /** Off: no UDP port and no relays until it is switched on (see `configure`). */
  enabled?: boolean;
  /** Listen on the UDP port; off leaves it closed, for a server only relays send to. */
  udp?: boolean;
  /** Game PCs may send over the web connection (with ADMIN_TOKEN). */
  relay?: boolean;
}

export interface GameStatus {
  enabled: boolean;
  /** The UDP port is meant to be open (off: only relays send). */
  udp: boolean;
  listening: boolean;
  host: string;
  port: number;
  /** Packets arrived in the last few seconds. */
  receiving: boolean;
  lastPacketAt?: number;
  packetsPerSecond: number;
  /** Packets of another game year or UDP format arrive: the game's setting needs to be 2025. */
  wrongFormat?: number;
  /** Another game sends too; it is ignored while the one followed sends. */
  otherGame: boolean;
  session?: { id: string; name: string };
  /** This machine's IPv4 addresses on the network, for the game's UDP settings. */
  addresses: string[];
  /** Relays connected: game PCs sending their packets over the web connection (see relay.ts). */
  relays: number;
  /** The last packet that came in over UDP (not from a relay): the port is reachable. */
  lastUdpAt?: number;
  /** When the UDP port opened. */
  listeningSince?: number;
  /** The server runs in a container, where the UDP port has to be published too. */
  container: boolean;
  error?: string;
}

/** Docker and Podman leave these files in their containers. */
export const IN_CONTAINER = ['/.dockerenv', '/run/.containerenv'].some((f) => fs.existsSync(f));

/** A game track's real circuit from MultiViewer (cached on disk), when it has one. */
export async function realCircuit(cache: DiskCache, trackId: number): Promise<RealCircuit | undefined> {
  const f1 = TRACKS[trackId]?.f1;
  if (!f1) return undefined;
  const c = await getCircuit(cache, f1.key, f1.year);
  return c?.x.length ? { key: f1.key, year: f1.year, x: c.x, y: c.y } : undefined;
}

export function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
}

export class GameSource extends EventEmitter implements LiveSource {
  timeline: Timeline | undefined;
  /** Relays connected (counted by relay.ts). */
  relays = 0;
  status: LiveStatus = { connected: false, authenticated: false, topics: [] };
  private socket?: dgram.Socket;
  private session?: GameSession;
  private recorder?: Recorder;
  private timer?: NodeJS.Timeout;
  private listening = false;
  private lastPacketAt?: number;
  private lastUdpAt?: number;
  private listeningSince?: number;
  private wrongFormat?: number;
  /** The last packet of the session followed, and of another game that was ignored. */
  private sessionAt = 0;
  private otherAt?: number;
  private count = 0;
  private rate = 0;
  private rateAt = 0;
  private error?: string;
  private capture?: fs.WriteStream;
  private captureStart = 0;

  constructor(
    private opts: GameSourceOptions,
    private readonly store: SessionStore,
    private readonly tracks: TrackStore,
    private readonly log: Logger,
    /** The real circuits, for maps fitted onto the game's tracks (none: the learned outlines). */
    private readonly circuit?: GameSessionOptions['circuit'],
  ) {
    super();
  }

  now(): number {
    return Date.now();
  }

  get game(): GameStatus {
    const meta = this.timeline?.meta;
    return {
      enabled: this.enabled,
      udp: this.udpEnabled,
      listening: this.listening,
      host: this.opts.host,
      port: this.port,
      receiving: this.receiving(Date.now()),
      lastPacketAt: this.lastPacketAt,
      packetsPerSecond: this.rate,
      wrongFormat: this.wrongFormat,
      otherGame: this.otherAt !== undefined && Date.now() - this.otherAt < QUIET_MS,
      session: meta ? { id: meta.id, name: `${meta.meetingName} · ${meta.sessionName}` } : undefined,
      addresses: lanAddresses(),
      relays: this.relays,
      lastUdpAt: this.lastUdpAt,
      listeningSince: this.listeningSince,
      container: IN_CONTAINER,
      error: this.error,
    };
  }

  /** Telemetry is on: the UDP port is open (or being opened) and relays may send. */
  get enabled(): boolean {
    return this.opts.enabled !== false;
  }

  /** The UDP port is to be open. */
  get udpEnabled(): boolean {
    return this.enabled && this.opts.udp !== false;
  }

  /** Relays may send the game's packets over the web connection. */
  get relayEnabled(): boolean {
    return this.enabled && this.opts.relay !== false;
  }

  start(): void {
    if (this.opts.capture) {
      fs.mkdirSync(path.dirname(this.opts.capture), { recursive: true });
      this.capture = fs.createWriteStream(this.opts.capture, { flags: 'a' });
      this.captureStart = Date.now();
    }
    this.timer = setInterval(() => this.tick(Date.now()), FLUSH_MS);
    if (this.udpEnabled) void this.listen();
  }

  /**
   * Switches telemetry on or off, moves it to another UDP port, or turns relays on or off, while
   * the server runs (from the admin page). Resolves once the port is open or has failed to open.
   */
  async configure(next: { enabled: boolean; udp: boolean; port: number; relay: boolean }): Promise<void> {
    const moved = next.port !== this.opts.port;
    const relayWas = this.relayEnabled;
    this.opts = { ...this.opts, ...next };
    if (relayWas && !this.relayEnabled) this.emit('relays-off');
    if (!this.udpEnabled) this.unlisten();
    else if (moved || !this.listening) await this.listen();
    this.log.info(next, 'game telemetry settings changed');
  }

  private unlisten(): void {
    this.socket?.close();
    this.socket = undefined;
    this.listening = false;
    this.listeningSince = undefined;
    this.lastUdpAt = undefined;
    this.error = undefined;
  }

  private listen(): Promise<void> {
    this.unlisten();
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = socket;
    socket.on('message', (buf) => {
      this.lastUdpAt = Date.now();
      this.receive(buf);
    });
    return new Promise((resolve) => {
      socket.on('error', (err) => {
        if (this.socket !== socket) return;
        this.error = String(err);
        this.listening = false;
        this.log.error({ err: String(err), port: this.opts.port }, 'game telemetry socket failed');
        resolve();
      });
      socket.bind(this.opts.port, this.opts.host, () => {
        if (this.socket !== socket) return resolve();
        this.listening = true;
        this.listeningSince = Date.now();
        this.log.info({ host: this.opts.host, port: socket.address().port }, 'listening for F1 25 telemetry');
        resolve();
      });
    });
  }

  /** The UDP port in use (the configured one, or the one picked for port 0). */
  get port(): number {
    return this.socket && this.listening ? this.socket.address().port : this.opts.port;
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    this.unlisten();
    await this.recorder?.close();
    this.capture?.end();
  }

  /** One packet from the game (public for replaying captures and tests). */
  receive(buf: Uint8Array, t = Date.now()): void {
    if (!this.enabled) return;
    this.lastPacketAt = t;
    this.count++;
    if (this.capture) {
      // Capture records: ms since the capture started (f64), length (u16), the packet.
      const head = Buffer.alloc(10);
      head.writeDoubleLE(t - this.captureStart, 0);
      head.writeUInt16LE(buf.length, 8);
      this.capture.write(Buffer.concat([head, buf]));
    }
    const p = decodePacket(buf);
    if (!p) {
      const format = readHeader(buf)?.packetFormat;
      if (format !== undefined && format !== PACKET_FORMAT) this.wrongFormat = format;
      return;
    }
    this.wrongFormat = undefined;
    const header = p.data.header;
    if (this.session?.id !== sessionIdOf(header)) {
      if (this.session && t - this.sessionAt < HOLD_MS) {
        this.otherAt = t;
        return;
      }
      this.rotate(header);
    }
    this.sessionAt = t;
    this.session!.handle(p, t);
  }

  private rotate(header: Parameters<typeof sessionIdOf>[0]): void {
    void this.recorder?.close();
    this.recorder = undefined;
    this.session = new GameSession(header, (ev) => this.append(ev), {
      tracks: this.tracks,
      circuit: this.circuit,
      onReady: (meta) => this.open(meta),
    });
  }

  private open(meta: SessionMeta): void {
    const tl = new Timeline();
    tl.meta = meta;
    this.timeline = tl;
    // Recorded like a live session, so it becomes a replay; the first events wait for the file.
    const recorder = new Recorder(this.store, tl, this.log);
    this.recorder = recorder;
    recorder.open().catch((err: unknown) => {
      this.log.warn({ err: String(err) }, 'could not open game recording');
      if (this.recorder === recorder) this.recorder = undefined;
    });
    this.log.info({ session: meta.id, name: `${meta.meetingName} ${meta.sessionName}` }, 'game session');
    this.setStatus(Date.now());
    this.emit('timeline', tl);
  }

  private append(ev: FeedEvent): void {
    this.timeline?.append(ev);
    this.recorder?.write(ev);
    this.emit('append', ev);
  }

  private receiving(t: number): boolean {
    return this.lastPacketAt !== undefined && t - this.lastPacketAt < QUIET_MS;
  }

  private tick(t: number): void {
    this.session?.flush(t);
    if (t - this.rateAt >= 1000) {
      this.rate = Math.round((this.count * 1000) / Math.max(1, t - this.rateAt));
      this.count = 0;
      this.rateAt = t;
    }
    if (this.status.connected !== this.receiving(t)) this.setStatus(t);
  }

  private setStatus(t: number): void {
    this.status = {
      connected: this.receiving(t),
      authenticated: true,
      topics: [],
      lastMessageAt: this.lastPacketAt,
      sessionKey: this.timeline?.meta?.key,
    };
    this.emit('status', this.status);
  }
}
