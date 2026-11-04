// Decodes F1 25 UDP packets. Anything that isn't a 2025-format packet of the exact size its id
// calls for is ignored, so stray traffic and other game years can't be misread.

import {
  EventDetails,
  PACKET_FORMAT,
  PacketCarDamageData,
  PacketCarSetupData,
  PacketCarStatusData,
  PacketCarTelemetryData,
  PacketEventData,
  PacketFinalClassificationData,
  PacketHeader,
  PacketLapData,
  PacketMotionData,
  PacketParticipantsData,
  PacketSessionData,
  PacketSessionHistoryData,
} from './spec';
import { read, sizeOf, type Read, type Struct } from './struct';

export const PACKETS = {
  motion: [0, PacketMotionData],
  session: [1, PacketSessionData],
  lapData: [2, PacketLapData],
  event: [3, PacketEventData],
  participants: [4, PacketParticipantsData],
  carSetups: [5, PacketCarSetupData],
  carTelemetry: [6, PacketCarTelemetryData],
  carStatus: [7, PacketCarStatusData],
  finalClassification: [8, PacketFinalClassificationData],
  carDamage: [10, PacketCarDamageData],
  sessionHistory: [11, PacketSessionHistoryData],
} as const satisfies Record<string, readonly [number, Struct]>;

export type PacketKind = keyof typeof PACKETS;
export type Header = Read<typeof PacketHeader>;
type Codes = keyof typeof EventDetails;
/** An event with its details, e.g. { code: 'PENA', vehicleIdx, penaltyType, … }. */
export type GameEvent =
  | { [C in Codes]: { code: C } & Read<(typeof EventDetails)[C]> }[Codes]
  | { code: 'SSTA' | 'SEND' | 'DRSE' | 'CHQF' | 'LGOT' | 'RDFL' };

export type Packet = {
  [K in PacketKind]: { kind: K; data: Read<(typeof PACKETS)[K][1]> };
}[PacketKind] & { event?: GameEvent };

const BY_ID = new Map<number, [PacketKind, Struct, number]>(
  Object.entries(PACKETS).map(([kind, [id, s]]) => [id, [kind as PacketKind, s, sizeOf(s)]]),
);
const HEADER_SIZE = sizeOf(PacketHeader);

/** The header alone, for packets of any year (to tell the user their UDP format is wrong). */
export function readHeader(buf: Uint8Array): Header | undefined {
  if (buf.length < HEADER_SIZE) return undefined;
  return read(PacketHeader, new DataView(buf.buffer, buf.byteOffset, buf.byteLength));
}

export function decodePacket(buf: Uint8Array): Packet | undefined {
  const header = readHeader(buf);
  if (!header || header.packetFormat !== PACKET_FORMAT) return undefined;
  const known = BY_ID.get(header.packetId);
  if (!known || buf.length !== known[2]) return undefined;
  const [kind, s] = known;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const data = read(s, view) as Packet['data'];
  const packet = { kind, data } as Packet;
  if (kind === 'event') {
    const code = (data as Read<typeof PacketEventData>).eventStringCode;
    const details = EventDetails[code as Codes] as Struct | undefined;
    packet.event = { code, ...(details ? read(details, view, HEADER_SIZE + 4) : {}) } as GameEvent;
  }
  return packet;
}

/** A session id from the game's 64-bit session UID. */
export const sessionIdOf = (h: Header) => `game-${h.sessionUID.toString(16).padStart(16, '0')}`;
