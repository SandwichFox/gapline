// One WebSocket per dashboard. The client joins live or a replay, then controls playback.

import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { ClientMessage, type LiveStatus, type ServerMessage } from '@f1dash/core';
import type { LiveSource } from '../live/live-service';
import type { Logger } from '../log';
import { PlaybackCursor } from '../timeline/cursor';
import { NotFoundError, type ReplayService } from '../timeline/replays';
import type { Timeline } from '../timeline/timeline';

const TICK_MS = 100;
/** Telemetry is skipped while a slow client has this much unsent data queued. */
const MAX_BUFFERED = 4 * 1024 * 1024;

export interface WsDeps {
  live?: LiveSource;
  replays: ReplayService;
  log: Logger;
}

export function registerWs(app: FastifyInstance, deps: WsDeps): void {
  app.get('/ws', { websocket: true }, (socket) => handleSocket(socket, deps));
}

export function handleSocket(socket: WebSocket, { live, replays, log }: WsDeps): void {
  let cursor: PlaybackCursor | undefined;
  let timer: NodeJS.Timeout | undefined;
  const cleanup: (() => void)[] = [];

  const send = (msg: ServerMessage) => {
    if (socket.readyState !== socket.OPEN) return;
    if (msg.type === 'telemetry' && socket.bufferedAmount > MAX_BUFFERED) return;
    socket.send(JSON.stringify(msg));
  };

  const reset = () => {
    clearInterval(timer);
    for (const fn of cleanup.splice(0)) fn();
    cursor = undefined;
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

  socket.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = ClientMessage.parse(JSON.parse(raw.toString()));
    } catch {
      send({ type: 'error', message: 'invalid message', code: 'bad-request' });
      return;
    }
    switch (msg.type) {
      case 'join-live': {
        reset();
        if (!live) {
          send({ type: 'error', message: 'live timing is disabled on this server', code: 'live-disabled' });
          return;
        }
        const c = new PlaybackCursor({ mode: 'live', send, liveNow: () => live.now() });
        c.delayMs = msg.delayMs ?? 0;
        const onTimeline = (tl: Timeline) => c.attach(tl, tl.meta);
        const onStatus = (status: LiveStatus) => send({ type: 'status', live: status });
        live.on('timeline', onTimeline);
        live.on('status', onStatus);
        cleanup.push(
          () => live.off('timeline', onTimeline),
          () => live.off('status', onStatus),
        );
        send({ type: 'status', live: live.status });
        if (live.timeline) c.attach(live.timeline, live.timeline.meta);
        startTicking(c);
        return;
      }
      case 'join-replay': {
        reset();
        const c = new PlaybackCursor({ mode: 'replay', send });
        cursor = c;
        replays.load(msg.sessionId).then(
          (tl) => {
            if (cursor !== c) return;
            if (msg.speed) c.speed = msg.speed;
            if (msg.paused) c.playing = false;
            c.attach(tl, tl.meta, msg.t);
            startTicking(c);
          },
          (err: unknown) => {
            if (cursor !== c) return;
            const notFound = err instanceof NotFoundError;
            if (!notFound) log.warn({ id: msg.sessionId, err: String(err) }, 'replay load failed');
            send({
              type: 'error',
              message: String((err as Error).message ?? err),
              code: notFound ? 'not-found' : 'load-failed',
            });
          },
        );
        return;
      }
    }
    if (!cursor) return;
    switch (msg.type) {
      case 'play':
        cursor.play();
        break;
      case 'pause':
        cursor.pause();
        break;
      case 'seek':
        cursor.seek(msg.t);
        break;
      case 'speed':
        cursor.setSpeed(msg.speed);
        break;
      case 'delay':
        cursor.setDelay(msg.delayMs);
        break;
      case 'focus':
        cursor.focus = new Set(msg.drivers);
        break;
    }
  });

  socket.on('close', reset);
  socket.on('error', reset);
}
