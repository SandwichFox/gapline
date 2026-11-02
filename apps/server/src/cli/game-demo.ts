// Plays a short, made-up F1 25 race into a server as UDP packets, the way the game sends them, to try
// game mode without the game. Nothing in it is real data.
//   pnpm --filter @gapline/server game:demo [host:port] [--laps 8] [--lap-ms 30000] [--rate 20]

import dgram from 'node:dgram';
import { parseArgs } from 'node:util';
import { GameSim } from '../game/sim';

export interface GameDemoOptions {
  host: string;
  port: number;
  laps: number;
  lapMs: number;
  /** Packets per second per kind, as the game's UDP send rate. */
  rate: number;
  /** Faster than real time. */
  speed?: number;
  signal?: AbortSignal;
}

/** Sends the race; resolves when it is over (or aborted). */
export async function playGameDemo(o: GameDemoOptions): Promise<void> {
  const socket = dgram.createSocket('udp4');
  // A new session each run, like the game does, so runs don't overwrite each other's replay.
  const uid = BigInt.asUintN(64, (BigInt(Date.now()) << 16n) | BigInt(Math.floor(Math.random() * 0xffff)));
  const sim = new GameSim({ laps: o.laps, lapMs: o.lapMs, uid });
  const dt = Math.round(1000 / o.rate);
  const wait = dt / (o.speed ?? 1);
  const started = performance.now();
  try {
    for (let ms = 0, i = 0; !sim.done && !o.signal?.aborted; ms += dt, i++) {
      for (const p of sim.tick(ms, dt)) socket.send(p, o.port, o.host);
      // Paced against the start, so slow sends don't add up.
      const due = started + (i + 1) * wait - performance.now();
      if (due > 0) await new Promise((r) => setTimeout(r, due));
    }
    // The game keeps sending the final classification for a while.
    for (let i = 0; i < 20 && !o.signal?.aborted; i++) {
      for (const p of sim.tick(sim.lapAt(o.laps + 2) + i * dt, dt)) socket.send(p, o.port, o.host);
      await new Promise((r) => setTimeout(r, wait));
    }
  } finally {
    socket.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      laps: { type: 'string', default: '8' },
      'lap-ms': { type: 'string', default: '30000' },
      rate: { type: 'string', default: '20' },
    },
  });
  const [host = '127.0.0.1', port = '20777'] = (positionals[0] ?? '').split(':').filter(Boolean);
  const o = {
    host,
    port: Number(port),
    laps: Number(values.laps),
    lapMs: Number(values['lap-ms']),
    rate: Number(values.rate),
  };
  console.log(`Sending a ${o.laps}-lap F1 25 demo race to ${o.host}:${o.port} at ${o.rate} Hz…`);
  await playGameDemo(o);
  console.log('Race over.');
}
