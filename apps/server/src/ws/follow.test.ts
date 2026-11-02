import { EventEmitter } from 'node:events';
import type { ClientMessage, FeedEvent, ServerMessage } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { LiveSource } from '../live/live-service';
import type { Logger } from '../log';
import type { ReplayService } from '../timeline/replays';
import { Timeline } from '../timeline/timeline';
import { Channels } from './channels';
import { handleSocket } from './handler';

const T0 = Date.UTC(2026, 9, 25, 20);
const KEY = 'overlay-key-0123456789';

/** A ten-minute session with a lap every 10 s. */
function timeline(): Timeline {
  const events: FeedEvent[] = [
    { t: T0, topic: 'SessionInfo', data: { Key: 1, Name: 'Race', Type: 'Race' }, full: true },
    { t: T0, topic: 'SessionStatus', data: { Status: 'Started' }, full: true },
  ];
  for (let i = 1; i <= 60; i++)
    events.push({ t: T0 + i * 10_000, topic: 'LapCount', data: { CurrentLap: i, TotalLaps: 60 } });
  const tl = new Timeline(60_000);
  tl.appendAll(events);
  return tl;
}

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMessage[] = [];
  send(data: string) {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  say(msg: ClientMessage) {
    this.emit('message', Buffer.from(JSON.stringify(msg)));
  }
  clock() {
    return this.sent.findLast((m) => m.type === 'clock') as Extract<ServerMessage, { type: 'clock' }>;
  }
  hellos() {
    return this.sent.filter((m) => m.type === 'hello').length;
  }
}

describe('an overlay following a dashboard', () => {
  let channels: Channels;
  const sockets: FakeSocket[] = [];
  const replays = { load: vi.fn(async () => timeline()) } as unknown as ReplayService;
  const log = { error() {}, warn() {}, info() {} } as unknown as Logger;
  /** The game's session, as the game source has it. */
  const game = Object.assign(new EventEmitter(), {
    timeline: Object.assign(timeline(), { meta: { id: 'game-0000000000000001' } }),
    status: { connected: true, authenticated: true, topics: [] },
    now: () => T0 + 200_000,
  }) as unknown as LiveSource;
  const open = () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    handleSocket(socket as unknown as WebSocket, { replays, game, log, channels });
    return socket;
  };

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'],
    });
    channels = new Channels();
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.emit('close');
    vi.useRealTimers();
  });

  it('joins the replay the dashboard plays, and pauses, seeks and changes speed with it', async () => {
    const dashboard = open();
    dashboard.say({ type: 'join-replay', sessionId: 'race', t: T0 + 100_000 });
    dashboard.say({ type: 'publish', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);

    const overlay = open();
    overlay.say({ type: 'follow', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlay.hellos()).toBe(1);
    expect(Math.abs(overlay.clock().t - dashboard.clock().t)).toBeLessThan(200);

    // Both play on; the overlay stays with the dashboard.
    await vi.advanceTimersByTimeAsync(5000);
    expect(Math.abs(overlay.clock().t - dashboard.clock().t)).toBeLessThan(1500);

    dashboard.say({ type: 'pause' });
    expect(overlay.clock().playing).toBe(false);
    dashboard.say({ type: 'seek', t: T0 + 400_000 });
    expect(overlay.clock().t).toBe(T0 + 400_000);
    dashboard.say({ type: 'speed', speed: 4 });
    expect(overlay.clock().speed).toBe(4);

    // The overlay can't steer.
    overlay.say({ type: 'play' });
    expect(overlay.clock().playing).toBe(false);
  });

  it('switches when the dashboard opens another replay, and waits for it to load', async () => {
    const dashboard = open();
    dashboard.say({ type: 'join-replay', sessionId: 'race' });
    dashboard.say({ type: 'publish', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);
    const overlay = open();
    overlay.say({ type: 'follow', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);

    dashboard.say({ type: 'join-replay', sessionId: 'quali', t: T0 + 300_000, paused: true });
    dashboard.say({ type: 'publish', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlay.hellos()).toBe(2);
    expect(overlay.clock()).toMatchObject({ t: T0 + 300_000, playing: false });
    expect(vi.mocked(replays.load).mock.calls.at(-1)).toEqual(['quali']);
  });

  it('follows a dashboard watching the game', async () => {
    const dashboard = open();
    dashboard.say({ type: 'join-game' });
    dashboard.say({ type: 'publish', channel: KEY });
    await vi.advanceTimersByTimeAsync(200);
    const overlay = open();
    overlay.say({ type: 'follow', channel: KEY });
    await vi.advanceTimersByTimeAsync(200);
    const hello = overlay.sent.find((m) => m.type === 'hello');
    expect(hello).toMatchObject({ mode: 'live', session: { id: 'game-0000000000000001' } });
    expect(overlay.clock().t).toBe(T0 + 200_000);
  });

  it('keeps playing where the dashboard was when the dashboard closes', async () => {
    const dashboard = open();
    dashboard.say({ type: 'join-replay', sessionId: 'race', t: T0 + 100_000 });
    dashboard.say({ type: 'publish', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);
    const overlay = open();
    overlay.say({ type: 'follow', channel: KEY });
    await vi.advanceTimersByTimeAsync(0);
    dashboard.emit('close');
    await vi.advanceTimersByTimeAsync(3000);
    expect(overlay.clock().playing).toBe(true);
    expect(overlay.clock().t).toBeGreaterThan(T0 + 102_000);
  });
});
