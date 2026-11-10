// The WebSocket to the server. One connection per tab; it rejoins its session after reconnects.
// A dashboard publishes what it plays under this browser's overlay key; a stream overlay follows it.

import type { ClientMessage, ServerMessage } from '@gapline/core';
import { overlayKey } from '../ui/settings';
import { playbackNow, useSession } from './store';

type Join = Extract<
  ClientMessage,
  { type: 'join-live' } | { type: 'join-game' } | { type: 'join-replay' } | { type: 'follow' }
>;

class Connection {
  private ws?: WebSocket;
  private join?: Join;
  private retry = 500;
  private timer?: ReturnType<typeof setTimeout>;
  /** Whether overlays may follow this tab; never an overlay's own (preview) connection. */
  private publishing = true;

  /** Overlays don't publish, so a preview on the same site can't take over the dashboard's channel. */
  setPublishing(on: boolean): void {
    this.publishing = on;
  }

  /** Joins a session; reconnects keep this session (replays resume where they were). */
  open(join: Join): void {
    const same = JSON.stringify(join) === JSON.stringify(this.join);
    this.join = join;
    if (!same) useSession.getState().reset();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (!same) this.sendJoin(this.ws, join);
      return;
    }
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) this.connect();
  }

  close(): void {
    this.join = undefined;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = undefined;
    ws?.close();
    useSession.getState().setConnection('idle');
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private connect(): void {
    // An explicit open can reconnect before the scheduled retry fires.
    clearTimeout(this.timer);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    useSession.getState().setConnection('connecting');
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.retry = 500;
      useSession.getState().setConnection('open');
      if (this.join) this.sendJoin(ws, this.resumeJoin(this.join));
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      try {
        useSession.getState().handle(JSON.parse(e.data as string) as ServerMessage);
      } catch (err) {
        console.error('bad server message', err);
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      useSession.getState().setConnection('closed');
      if (!this.join) return;
      this.timer = setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 15_000);
    };
  }

  private sendJoin(ws: WebSocket, join: Join): void {
    ws.send(JSON.stringify(join));
    // Overlays following this browser show what its dashboard plays.
    if (this.publishing && join.type !== 'follow')
      ws.send(JSON.stringify({ type: 'publish', channel: overlayKey() }));
  }

  /** After a reconnect, live keeps its current delay and a replay its position and speed. */
  private resumeJoin(join: Join): Join {
    const s = useSession.getState();
    if (join.type === 'follow') return join;
    if (join.type === 'join-live' || join.type === 'join-game')
      return s.mode === 'live' ? { ...join, delayMs: s.clock.delayMs } : join;
    if (s.mode !== 'replay' || !s.clock.t) return join;
    return { ...join, t: playbackNow(), speed: s.clock.speed, paused: !s.clock.playing };
  }
}

export const connection = new Connection();
