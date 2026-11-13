import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { silentLogger } from '../log';
import { SessionStore } from '../timeline/store';
import { GameSource } from './game-source';
import { RelayKey, registerGameRelay } from './relay';
import { GameSim } from './sim';
import { TrackStore } from './track';

describe('a game relay', () => {
  let dir: string;
  let app: FastifyInstance;
  let game: GameSource;
  let key: RelayKey;
  let url: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gapline-relay-'));
    game = new GameSource(
      { host: '127.0.0.1', port: 0 },
      new SessionStore(dir),
      new TrackStore(path.join(dir, 'tracks')),
      silentLogger,
    );
    key = await RelayKey.load(dir);
    app = Fastify();
    await app.register(fastifyWebsocket);
    registerGameRelay(app, { game, key, log: silentLogger });
    await app.listen({ host: '127.0.0.1', port: 0 });
    url = `ws://127.0.0.1:${(app.server.address() as { port: number }).port}/ws/game`;
  });

  afterEach(async () => {
    await app.close();
    await game.stop();
    await fs.rm(dir, { recursive: true, force: true });
  });

  const connect = async () => {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject));
    return ws;
  };
  const closed = (ws: WebSocket) => new Promise<number>((resolve) => ws.once('close', resolve));

  it('keeps a key, made once', async () => {
    expect(key.value).toMatch(/^[\w-]{24}$/);
    expect((await RelayKey.load(dir)).value).toBe(key.value);
    const old = key.value;
    await key.rotate();
    expect(key.value).not.toBe(old);
    expect((await RelayKey.load(dir, 'from-env')).value).toBe('from-env');
  });

  it('turns away a relay without the right key', async () => {
    const ws = await connect();
    ws.send('not-the-key');
    expect(await closed(ws)).toBe(1008);
    const sneaky = await connect();
    sneaky.send(Buffer.alloc(100));
    expect(await closed(sneaky)).toBe(1008);
    expect(game.relays).toBe(0);
  });

  it("brings the game's packets in once it has the key", async () => {
    const ws = await connect();
    const ok = new Promise<string>((resolve) => ws.once('message', (m) => resolve(String(m))));
    ws.send(key.value);
    expect(await ok).toBe('ok');
    expect(game.relays).toBe(1);
    const timeline = new Promise((resolve) => game.once('timeline', resolve));
    const sim = new GameSim({ laps: 2, lapMs: 5_000 });
    for (let ms = 0; ms < 500; ms += 50) for (const p of sim.tick(ms, 50)) ws.send(p);
    // Text and oversized messages are not packets.
    ws.send('hello');
    ws.send(Buffer.alloc(5000));
    await timeline;
    expect(game.timeline?.meta?.sessionName).toBe('Race');
    expect(game.game).toMatchObject({ receiving: true, relays: 1 });
    // The relay's packets say nothing about the UDP port.
    expect(game.game.lastUdpAt).toBeUndefined();
    ws.close();
    await closed(ws);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(game.relays).toBe(0);
  });

  it('lets relays go and turns new ones away once they are switched off', async () => {
    const ws = await connect();
    const ok = new Promise<string>((resolve) => ws.once('message', (m) => resolve(String(m))));
    ws.send(key.value);
    expect(await ok).toBe('ok');
    const gone = closed(ws);
    await game.configure({ enabled: true, udp: false, port: 0, relay: false });
    expect(await gone).toBe(1008);
    const late = await connect();
    expect(await closed(late)).toBe(1008);

    // UDP off, relays on: relays still send.
    await game.configure({ enabled: true, udp: false, port: 0, relay: true });
    const again = await connect();
    const answer = new Promise<string>((resolve) => again.once('message', (m) => resolve(String(m))));
    again.send(key.value);
    expect(await answer).toBe('ok');
    again.close();
    await closed(again);
  });
});
