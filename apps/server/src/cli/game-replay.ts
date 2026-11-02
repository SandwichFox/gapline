// Plays a capture of the game's packets (GAME_CAPTURE=<file>) back into a server, in real time or
// faster, to look into a real session again.
//   pnpm --filter @gapline/server game:replay <file> [host:port] [--speed 4]

import dgram from 'node:dgram';
import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';

/** Capture records: ms since the capture started (f64), length (u16), the packet. */
export function* readCapture(buf: Buffer): Generator<{ ms: number; packet: Buffer }> {
  for (let o = 0; o + 10 <= buf.length;) {
    const ms = buf.readDoubleLE(o);
    const len = buf.readUInt16LE(o + 8);
    if (o + 10 + len > buf.length) return;
    yield { ms, packet: buf.subarray(o + 10, o + 10 + len) };
    o += 10 + len;
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { speed: { type: 'string', default: '1' } },
});
const file = positionals[0];
if (!file) {
  console.error('usage: game:replay <capture file> [host:port] [--speed 4]');
  process.exit(1);
}
const [host = '127.0.0.1', port = '20777'] = (positionals[1] ?? '').split(':').filter(Boolean);
const speed = Number(values.speed);
const socket = dgram.createSocket('udp4');
const started = performance.now();
let count = 0;
for (const { ms, packet } of readCapture(await fs.readFile(file))) {
  const due = started + ms / speed - performance.now();
  if (due > 1) await new Promise((r) => setTimeout(r, due));
  socket.send(packet, Number(port), host);
  count++;
}
socket.close();
console.log(`Sent ${count} packets to ${host}:${port}.`);
