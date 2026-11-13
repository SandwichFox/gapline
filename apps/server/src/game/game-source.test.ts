import dgram from 'node:dgram';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { selectHeader } from '@gapline/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { silentLogger } from '../log';
import { ReplayService } from '../timeline/replays';
import { SessionStore } from '../timeline/store';
import type { Timeline } from '../timeline/timeline';
import { encodePacket } from './encode';
import { GameSource } from './game-source';
import { GameSim } from './sim';
import { TrackStore } from './track';

const T0 = Date.UTC(2026, 9, 26, 18);

describe('the game source', () => {
  let dir: string;
  let store: SessionStore;
  let source: GameSource;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-game-'));
    store = new SessionStore(dir);
    source = new GameSource(
      { host: '127.0.0.1', port: 0 },
      store,
      new TrackStore(path.join(dir, 'game', 'tracks')),
      silentLogger,
    );
  });

  afterEach(async () => {
    await source.stop();
    await fs.rm(dir, { recursive: true, force: true });
  });

  /** Feeds a whole simulated race straight in, with the flushes the timer would do. */
  function play(sim: GameSim, from = T0) {
    let ms = 0;
    for (; !sim.done; ms += 50) {
      for (const p of sim.tick(ms, 50)) source.receive(p, from + ms);
      if (ms % 250 === 0) (source as unknown as { tick(t: number): void }).tick(from + ms);
    }
    (source as unknown as { tick(t: number): void }).tick(from + ms + 1000);
  }

  it('turns the race into a timeline and records it as a replay', async () => {
    const timelines: Timeline[] = [];
    source.on('timeline', (tl: Timeline) => timelines.push(tl));
    play(new GameSim({ laps: 3, lapMs: 10_000 }));
    expect(timelines).toHaveLength(1);
    expect(source.timeline?.meta?.id).toBe('game-5eedf12500000001');
    expect(selectHeader(source.timeline!.head)).toMatchObject({ meeting: 'Dutch Grand Prix', totalLaps: 3 });
    await source.stop();

    const stored = await store.readMeta('game-5eedf12500000001');
    expect(stored?.sources.recording).toMatchObject({ complete: true, telemetry: true });
    const replay = await new ReplayService(store, silentLogger).load('game-5eedf12500000001');
    expect(replay.events.length).toBe(source.timeline!.events.length);
    expect(replay.head.topics.GameTrack?.Coverage).toBe(1);
    // The learned outline is kept for the next session at the track.
    expect(await fs.readdir(path.join(dir, 'game', 'tracks'))).toEqual(['26-4000.json']);
  });

  it('starts a new session when the game does', () => {
    play(new GameSim({ laps: 1, lapMs: 5_000, uid: 1n }));
    const first = source.timeline;
    play(new GameSim({ laps: 1, lapMs: 5_000, uid: 2n }), T0 + 60_000);
    expect(first?.meta?.id).toBe('game-0000000000000001');
    expect(source.timeline?.meta?.id).toBe('game-0000000000000002');
  });

  it('follows one game at a time, and the next once the first goes quiet', () => {
    const timelines: Timeline[] = [];
    source.on('timeline', (tl: Timeline) => timelines.push(tl));
    const mine = new GameSim({ laps: 2, lapMs: 5_000, uid: 1n });
    const other = new GameSim({ laps: 2, lapMs: 5_000, uid: 2n });
    const now = Date.now();
    // Both games send at once, the other one starting a moment later.
    for (let ms = 0; ms < 4_000; ms += 50) {
      for (const p of mine.tick(ms, 50)) source.receive(p, now + ms);
      if (ms >= 500) for (const p of other.tick(ms - 500, 50)) source.receive(p, now + ms);
    }
    expect(timelines.map((tl) => tl.meta?.id)).toEqual(['game-0000000000000001']);
    expect(source.game.otherGame).toBe(true);
    expect(selectHeader(source.timeline!.head).lap).toBeGreaterThan(0);

    // The first game stops; after a few seconds of quiet the other one is followed.
    for (let ms = 4_000; ms < 16_000; ms += 50)
      for (const p of other.tick(ms - 500, 50)) source.receive(p, now + ms);
    expect(timelines.map((tl) => tl.meta?.id)).toEqual(['game-0000000000000001', 'game-0000000000000002']);
  });

  it('notices packets of another game year', () => {
    const p = encodePacket('event', { eventStringCode: 'SSTA', eventDetails: new Uint8Array(12) } as never, {
      sessionUID: 1n,
    });
    new DataView(p.buffer, p.byteOffset).setUint16(0, 2024, true);
    source.receive(p);
    expect(source.game).toMatchObject({ receiving: true, wrongFormat: 2024 });
    // Not over UDP: nothing about the port yet.
    expect(source.game.lastUdpAt).toBeUndefined();
    expect(source.timeline).toBeUndefined();
  });

  it('listens on UDP', async () => {
    source.start();
    await new Promise((r) => setTimeout(r, 50));
    const socket = dgram.createSocket('udp4');
    const sim = new GameSim({ laps: 2, lapMs: 5_000 });
    const timeline = new Promise<Timeline>((r) => source.once('timeline', r));
    for (let ms = 0; ms < 500; ms += 50)
      for (const p of sim.tick(ms, 50)) socket.send(p, source.port, '127.0.0.1');
    const tl = await timeline;
    socket.close();
    expect(tl.meta?.sessionName).toBe('Race');
    expect(source.game).toMatchObject({ listening: true, receiving: true, port: source.port });
    // Packets over UDP show that the port is reachable.
    expect(source.game.lastUdpAt).toBeGreaterThan(0);
    expect(source.game.listeningSince).toBeLessThanOrEqual(source.game.lastUdpAt!);
    expect(source.status.connected).toBe(true);
  });

  it('says when it cannot open the UDP port', async () => {
    const taken = dgram.createSocket('udp4');
    await new Promise<void>((r) => taken.bind(0, '127.0.0.1', r));
    const busy = new GameSource(
      { host: '127.0.0.1', port: taken.address().port },
      store,
      new TrackStore(path.join(dir, 'game', 'tracks')),
      silentLogger,
    );
    busy.start();
    await new Promise((r) => setTimeout(r, 50));
    expect(busy.game).toMatchObject({ listening: false, error: expect.stringContaining('EADDRINUSE') });
    expect(busy.game.listeningSince).toBeUndefined();
    await busy.stop();
    taken.close();
  });

  it('opens, moves and closes the UDP port while it runs', async () => {
    source.start();
    await new Promise((r) => setTimeout(r, 50));
    expect(source.game).toMatchObject({ enabled: true, udp: true, listening: true });

    // Only relays: the port is closed.
    await source.configure({ enabled: true, udp: false, port: 0, relay: true });
    expect(source.game).toMatchObject({ enabled: true, udp: false, listening: false });
    expect(source.relayEnabled).toBe(true);

    // Another port.
    const free = dgram.createSocket('udp4');
    await new Promise<void>((r) => free.bind(0, '127.0.0.1', r));
    const port = free.address().port;
    await new Promise<void>((r) => free.close(() => r()));
    await source.configure({ enabled: true, udp: true, port, relay: true });
    expect(source.game).toMatchObject({ udp: true, listening: true, port });

    // Off: nothing listens and packets are ignored.
    await source.configure({ enabled: false, udp: true, port, relay: true });
    expect(source.game).toMatchObject({ enabled: false, udp: false, listening: false });
    expect(source.relayEnabled).toBe(false);
    play(new GameSim({ laps: 1, lapMs: 5_000 }));
    expect(source.timeline).toBeUndefined();
  });

  it('starts with the UDP port closed when told to', async () => {
    const relayOnly = new GameSource(
      { host: '127.0.0.1', port: 0, udp: false },
      store,
      new TrackStore(path.join(dir, 'game', 'tracks')),
      silentLogger,
    );
    relayOnly.start();
    await new Promise((r) => setTimeout(r, 50));
    expect(relayOnly.game).toMatchObject({ enabled: true, udp: false, listening: false });
    expect(relayOnly.relayEnabled).toBe(true);
    await relayOnly.stop();
  });
});
