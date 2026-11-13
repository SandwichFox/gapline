// Game telemetry over the web connection, for a server the game can't reach with UDP (a NAS, a
// container without the UDP port, a server on the internet): a relay on the game PC (the PowerShell
// script from relay-script.ts) takes the game's UDP packets and sends each one over a WebSocket.
// The relay first sends the key; packets from anyone without it never reach the game source.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { RawData } from 'ws';
import type { Logger } from '../log';
import type { GameSource } from './game-source';

/** The game's packets are at most about 1.5 KB. */
const MAX_PACKET = 2048;
/** Far above the game's 60 Hz send rate (about 600 packets a second). */
const MAX_PER_SECOND = 3000;
const AUTH_MS = 5000;

export const RELAY_PATH = '/ws/game';

/** The relay key: from GAME_RELAY_KEY, or made once and kept in DATA_DIR/game/relay-key. */
export class RelayKey {
  private constructor(
    private key: string,
    private readonly file: string,
    /** Set by GAME_RELAY_KEY, so it can't be replaced from the app. */
    readonly fixed: boolean,
  ) {}

  static async load(dataDir: string, fixed?: string): Promise<RelayKey> {
    const file = path.join(dataDir, 'game', 'relay-key');
    if (fixed) return new RelayKey(fixed, file, true);
    const stored = (await fs.readFile(file, 'utf8').catch(() => '')).trim();
    const key = new RelayKey(stored, file, false);
    if (!stored) await key.rotate();
    return key;
  }

  get value(): string {
    return this.key;
  }

  /** A new key; scripts with the old one stop working. */
  async rotate(): Promise<string> {
    if (this.fixed) throw new Error('the relay key is set by GAME_RELAY_KEY');
    const key = randomBytes(18).toString('base64url');
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${key}\n`, { mode: 0o600 });
    this.key = key;
    return key;
  }

  matches(given: string): boolean {
    const a = Buffer.from(given);
    const b = Buffer.from(this.key);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

const bytesOf = (raw: RawData): Buffer =>
  Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw);

export function registerGameRelay(
  app: FastifyInstance,
  deps: { game: GameSource; key: RelayKey; log: Logger },
): void {
  const { game, key, log } = deps;
  // Relays switched off on the admin page: the ones connected are let go.
  const open = new Set<{ close(code: number, reason: string): void }>();
  game.on('relays-off', () => {
    for (const socket of open) socket.close(1008, 'relays off');
  });
  app.get(RELAY_PATH, { websocket: true }, (socket, req) => {
    if (!game.relayEnabled) {
      socket.close(1008, 'relays off');
      return;
    }
    let authed = false;
    let second = 0;
    let count = 0;
    const timer = setTimeout(() => socket.close(1008, 'key expected'), AUTH_MS);
    socket.on('message', (raw, isBinary) => {
      if (!authed) {
        if (isBinary || !key.matches(bytesOf(raw).toString('utf8').trim())) {
          log.warn({ ip: req.ip }, 'game relay refused: wrong key');
          socket.close(1008, 'wrong key');
          return;
        }
        authed = true;
        open.add(socket);
        clearTimeout(timer);
        game.relays++;
        log.info({ ip: req.ip }, 'game relay connected');
        socket.send('ok');
        return;
      }
      if (!isBinary) return;
      const now = Math.floor(Date.now() / 1000);
      if (now !== second) [second, count] = [now, 0];
      if (++count > MAX_PER_SECOND) return;
      const buf = bytesOf(raw);
      if (buf.length <= MAX_PACKET) game.receive(buf);
    });
    socket.on('close', () => {
      clearTimeout(timer);
      open.delete(socket);
      if (authed) {
        game.relays--;
        log.info({ ip: req.ip }, 'game relay disconnected');
      }
    });
  });
}
