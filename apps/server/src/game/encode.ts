// Writes F1 25 packets: for tests and the synthetic game session (cli/game-demo.ts).

import { PACKETS, type GameEvent, type Header, type PacketKind } from './packets';
import { EventDetails, PACKET_FORMAT, PacketHeader } from './spec';
import { sizeOf, write, type Read, type Struct } from './struct';

type DeepPartial<T> = T extends bigint | number | string
  ? T
  : T extends (infer U)[]
    ? DeepPartial<U>[]
    : { [K in keyof T]?: DeepPartial<T[K]> };

export type PacketInput<K extends PacketKind> = DeepPartial<Read<(typeof PACKETS)[K][1]>>;

const HEADER_SIZE = sizeOf(PacketHeader);

export function encodePacket<K extends PacketKind>(
  kind: K,
  data: PacketInput<K>,
  header: Partial<Header> = {},
): Uint8Array {
  const [id, s] = PACKETS[kind];
  const buf = new Uint8Array(sizeOf(s));
  const given = (data as { header?: Partial<Header> }).header;
  write(
    s,
    {
      ...(data as Record<string, unknown>),
      header: {
        packetFormat: PACKET_FORMAT,
        gameYear: 25,
        gameMajorVersion: 1,
        gameMinorVersion: 0,
        packetVersion: 1,
        secondaryPlayerCarIndex: 255,
        ...given,
        ...header,
        packetId: id,
      },
    },
    new DataView(buf.buffer),
  );
  return buf;
}

export function encodeEvent(event: GameEvent, header: Partial<Header> = {}): Uint8Array {
  const buf = encodePacket('event', { eventStringCode: event.code }, header);
  const details = (EventDetails as Record<string, Struct>)[event.code];
  if (details) write(details, event, new DataView(buf.buffer), HEADER_SIZE + 4);
  return buf;
}
