// One WebSocket per dashboard. The client joins live, the game or a replay, then controls playback. A
// dashboard can publish what it plays on a channel, and an overlay (an OBS browser source) follow
// it: the overlay's playback then mirrors the dashboard's, joins, pauses, seeks and all.

import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { LiveStatus, ServerMessage } from '@gapline/core';
import { ClientMessage } from '@gapline/core/messages';
import type { LiveSource } from '../live/live-service';
import type { Logger } from '../log';
import { PlaybackCursor } from '../timeline/cursor';
import { NotFoundError, type ReplayService } from '../timeline/replays';
import type { Timeline } from '../timeline/timeline';
import { Channels, type Publisher, type Watch } from './channels';

const TICK_MS = 100;
/** Telemetry is skipped while a slow client has this much unsent data queued. */
const MAX_BUFFERED = 4 * 1024 * 1024;
/** How far a follower may drift from the dashboard before it seeks to catch up. */
const DRIFT_MS = 1500;

export interface WsDeps {
  live?: LiveSource;
  /** Telemetry from the F1 25 game. */
  game?: LiveSource;
  replays: ReplayService;
  log: Logger;
  channels?: Channels;
}

/** The channels of this server's sockets, unless a test brings its own. */
const serverChannels = new Channels();

export function registerWs(app: FastifyInstance, deps: WsDeps): void {
  app.get('/ws', { websocket: true }, (socket) => handleSocket(socket, deps));
}

export function handleSocket(
  socket: WebSocket,
  { live, game, replays, log, channels = serverChannels }: WsDeps,
): void {
  let cursor: PlaybackCursor | undefined;
  let timer: NodeJS.Timeout | undefined;
  const cleanup: (() => void)[] = [];
  /** The session this socket plays, once its cursor has sent a clock. */
  let watching: { mode: 'live' | 'game' } | { mode: 'replay'; sessionId: string } | undefined;
  let clocked = false;
  /** Set while handling the viewer's own action, so the clock it sends makes this the followed dashboard. */
  let active = false;
  let publisher: Publisher | undefined;
  let unfollow: (() => void) | undefined;
  /** What to follow once the replay being loaded is ready. */
  let pending: Watch | undefined;

  const watch = (): Watch | undefined => {
    if (!cursor || !watching || !clocked) return undefined;
    return watching.mode !== 'replay'
      ? { mode: watching.mode, delayMs: cursor.delayMs }
      : {
          mode: 'replay',
          sessionId: watching.sessionId,
          t: cursor.pos,
          playing: cursor.playing,
          speed: cursor.speed,
        };
  };

  const send = (msg: ServerMessage) => {
    if (msg.type === 'clock') {
      clocked = true;
      const w = publisher && watch();
      if (w) publisher?.publish(w, active);
    }
    if (socket.readyState !== socket.OPEN) return;
    if (msg.type === 'telemetry' && socket.bufferedAmount > MAX_BUFFERED) return;
    socket.send(JSON.stringify(msg));
  };

  const asViewer = (fn: () => void) => {
    active = true;
    try {
      fn();
    } finally {
      active = false;
    }
  };

  const reset = () => {
    clearInterval(timer);
    for (const fn of cleanup.splice(0)) fn();
    cursor = undefined;
    watching = undefined;
    clocked = false;
    pending = undefined;
  };

  const startTicking = (c: PlaybackCursor) => {
    cursor = c;
    timer = setInterval(() => {
      try {
        c.tick();
      } catch (err) {
        log.error({ err: String(err) }, 'cursor tick failed');
      }
    }, TICK_MS);
  };

  /** Live timing, or the game's session: both are sources that grow while they are watched. */
  const joinLive = (delayMs: number, mode: 'live' | 'game' = 'live') => {
    reset();
    const source = mode === 'game' ? game : live;
    if (!source) {
      send(
        mode === 'game'
          ? { type: 'error', message: 'game telemetry is off on this server', code: 'game-disabled' }
          : { type: 'error', message: 'live timing is disabled on this server', code: 'live-disabled' },
      );
      return;
    }
    const c = new PlaybackCursor({ mode: 'live', send, liveNow: () => source.now() });
    c.delayMs = delayMs;
    watching = { mode };
    cursor = c;
    const onTimeline = (tl: Timeline) => c.attach(tl, tl.meta);
    const onStatus = (status: LiveStatus) => send({ type: 'status', live: status });
    source.on('timeline', onTimeline);
    source.on('status', onStatus);
    cleanup.push(
      () => source.off('timeline', onTimeline),
      () => source.off('status', onStatus),
    );
    send({ type: 'status', live: source.status });
    if (source.timeline) c.attach(source.timeline, source.timeline.meta);
    startTicking(c);
  };

  const joinReplay = (sessionId: string, t?: number, speed?: number, paused?: boolean, viewer = false) => {
    reset();
    const c = new PlaybackCursor({ mode: 'replay', send });
    cursor = c;
    watching = { mode: 'replay', sessionId };
    replays.load(sessionId).then(
      (tl) => {
        if (cursor !== c) return;
        if (speed) c.speed = speed;
        if (paused) c.playing = false;
        const attach = () => c.attach(tl, tl.meta, t);
        if (viewer) asViewer(attach);
        else attach();
        startTicking(c);
        if (pending) {
          const w = pending;
          pending = undefined;
          follow(w);
        }
      },
      (err: unknown) => {
        if (cursor !== c) return;
        const notFound = err instanceof NotFoundError;
        if (!notFound) log.warn({ id: sessionId, err: String(err) }, 'replay load failed');
        send({
          type: 'error',
          message: String((err as Error).message ?? err),
          code: notFound ? 'not-found' : 'load-failed',
        });
      },
    );
  };

  /** Brings this (following) socket to where the dashboard is. */
  const follow = (w: Watch) => {
    if (w.mode !== 'replay') {
      if (watching?.mode !== w.mode || !cursor) joinLive(w.delayMs, w.mode);
      else if (Math.abs(cursor.delayMs - w.delayMs) > DRIFT_MS) cursor.setDelay(w.delayMs);
      return;
    }
    if (watching?.mode !== 'replay' || watching.sessionId !== w.sessionId || !cursor) {
      joinReplay(w.sessionId, w.t, w.speed, !w.playing);
      return;
    }
    if (!clocked) {
      pending = w;
      return;
    }
    if (cursor.speed !== w.speed) cursor.setSpeed(w.speed);
    if (w.playing && !cursor.playing) cursor.play();
    if (!w.playing && cursor.playing) cursor.pause();
    if (Math.abs(cursor.pos - w.t) > DRIFT_MS) cursor.seek(w.t);
  };

  const stopFollowing = () => {
    unfollow?.();
    unfollow = undefined;
  };

  socket.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = ClientMessage.parse(JSON.parse(raw.toString()));
    } catch {
      send({ type: 'error', message: 'invalid message', code: 'bad-request' });
      return;
    }
    switch (msg.type) {
      case 'join-live':
        stopFollowing();
        asViewer(() => joinLive(msg.delayMs ?? 0));
        return;
      case 'join-game':
        stopFollowing();
        asViewer(() => joinLive(msg.delayMs ?? 0, 'game'));
        return;
      case 'join-replay':
        stopFollowing();
        joinReplay(msg.sessionId, msg.t, msg.speed, msg.paused, true);
        return;
      case 'publish': {
        publisher?.release();
        publisher = channels.publisher(msg.channel);
        // Opening a dashboard counts as using it.
        const w = watch();
        if (w) publisher.publish(w, true);
        return;
      }
      case 'follow':
        stopFollowing();
        reset();
        unfollow = channels.follow(msg.channel, follow);
        // Until the dashboard says what it plays, show live timing if there is any.
        if (!watching && live) joinLive(0);
        return;
    }
    if (!cursor) return;
    if (msg.type === 'focus') {
      cursor.focus = new Set(msg.drivers);
      return;
    }
    // A follower's playback is the dashboard's.
    if (unfollow) return;
    const c = cursor;
    asViewer(() => {
      switch (msg.type) {
        case 'play':
          c.play();
          break;
        case 'pause':
          c.pause();
          break;
        case 'seek':
          c.seek(msg.t);
          break;
        case 'speed':
          c.setSpeed(msg.speed);
          break;
        case 'delay':
          c.setDelay(msg.delayMs);
          break;
      }
    });
  });

  const close = () => {
    reset();
    stopFollowing();
    publisher?.release();
    publisher = undefined;
  };
  socket.on('close', close);
  socket.on('error', close);
}
