import { describe, expect, it } from 'vitest';
import { encodeEvent, encodePacket } from './encode';
import { decodePacket, PACKETS, sessionIdOf } from './packets';
import {
  CarStatusData,
  CarTelemetryData,
  LapData,
  PacketHeader,
  PacketSessionData,
  ParticipantData,
} from './spec';
import { sizeOf, type Struct } from './struct';

/** Where a field starts in a struct. */
function offsetOf(s: Struct, name: string): number {
  let o = 0;
  for (const f of s) {
    if (f[0] === name) return o;
    o += sizeOf([f]);
  }
  throw new Error(`no field ${name}`);
}

describe('F1 25 packets', () => {
  it('are the sizes EA publishes', () => {
    const sizes = Object.fromEntries(Object.entries(PACKETS).map(([k, [, s]]) => [k, sizeOf(s)]));
    expect(sizeOf(PacketHeader)).toBe(29);
    expect(sizes).toEqual({
      motion: 1349,
      session: 753,
      lapData: 1285,
      event: 45,
      participants: 1284,
      carSetups: 1133,
      carTelemetry: 1352,
      carStatus: 1239,
      finalClassification: 1042,
      carDamage: 1041,
      sessionHistory: 1460,
    });
  });

  it('have their fields where the spec puts them', () => {
    // Counted by hand from EA's spec; a field out of order moves these.
    expect(sizeOf(LapData)).toBe(57);
    expect([
      offsetOf(LapData, 'lapDistance'),
      offsetOf(LapData, 'carPosition'),
      offsetOf(LapData, 'currentLapNum'),
      offsetOf(LapData, 'pitStatus'),
      offsetOf(LapData, 'gridPosition'),
      offsetOf(LapData, 'resultStatus'),
      offsetOf(LapData, 'speedTrapFastestSpeed'),
    ]).toEqual([20, 32, 33, 34, 43, 45, 52]);
    expect(sizeOf(CarStatusData)).toBe(55);
    expect([
      offsetOf(CarStatusData, 'fuelInTank'),
      offsetOf(CarStatusData, 'visualTyreCompound'),
      offsetOf(CarStatusData, 'ersStoreEnergy'),
    ]).toEqual([5, 26, 37]);
    expect(sizeOf(CarTelemetryData)).toBe(60);
    expect([
      offsetOf(CarTelemetryData, 'engineRPM'),
      offsetOf(CarTelemetryData, 'brakesTemperature'),
    ]).toEqual([16, 22]);
    expect(sizeOf(ParticipantData)).toBe(57);
    expect([offsetOf(ParticipantData, 'raceNumber'), offsetOf(ParticipantData, 'name')]).toEqual([5, 7]);
    expect([
      offsetOf(PacketSessionData, 'trackId'),
      offsetOf(PacketSessionData, 'safetyCarStatus'),
      offsetOf(PacketSessionData, 'sector2LapDistanceStart'),
    ]).toEqual([36, 153, 745]);
  });

  it('decode what was encoded, field by field', () => {
    const lapData = Array.from({ length: 22 }, () => ({}));
    lapData[3] = {
      lastLapTimeInMS: 91_234,
      deltaToRaceLeaderMSPart: 4_567,
      deltaToRaceLeaderMinutesPart: 1,
      lapDistance: 1234.5,
      carPosition: 4,
      currentLapNum: 12,
      pitStatus: 2,
      resultStatus: 2,
      speedTrapFastestSpeed: 321.5,
    };
    const p = decodePacket(
      encodePacket('lapData', { lapData }, { sessionUID: 0xabcdef0123456789n, playerCarIndex: 3 }),
    );
    expect(p?.kind).toBe('lapData');
    if (p?.kind !== 'lapData') return;
    expect(p.data.header).toMatchObject({ packetFormat: 2025, packetId: 2, playerCarIndex: 3 });
    expect(sessionIdOf(p.data.header)).toBe('game-abcdef0123456789');
    expect(p.data.lapData[3]).toMatchObject({
      lastLapTimeInMS: 91_234,
      deltaToRaceLeaderMSPart: 4_567,
      deltaToRaceLeaderMinutesPart: 1,
      lapDistance: 1234.5,
      carPosition: 4,
      currentLapNum: 12,
      pitStatus: 2,
      resultStatus: 2,
      speedTrapFastestSpeed: 321.5,
    });
    expect(p.data.lapData[4]!.carPosition).toBe(0);

    const names = decodePacket(
      encodePacket('participants', {
        numActiveCars: 2,
        participants: [
          { raceNumber: 4, teamId: 8, name: 'NORRIS' },
          { raceNumber: 81, name: 'Spieler Ä' },
        ],
      }),
    );
    expect(names?.kind === 'participants' && names.data.participants.slice(0, 2)).toMatchObject([
      { raceNumber: 4, teamId: 8, name: 'NORRIS' },
      { raceNumber: 81, name: 'Spieler Ä' },
    ]);
  });

  it('decode events with their details', () => {
    const pena = decodePacket(
      encodeEvent({
        code: 'PENA',
        penaltyType: 4,
        infringementType: 7,
        vehicleIdx: 5,
        otherVehicleIdx: 255,
        time: 5,
        lapNum: 12,
        placesGained: 0,
      }),
    );
    expect(pena?.event).toEqual({
      code: 'PENA',
      penaltyType: 4,
      infringementType: 7,
      vehicleIdx: 5,
      otherVehicleIdx: 255,
      time: 5,
      lapNum: 12,
      placesGained: 0,
    });
    const fastest = decodePacket(encodeEvent({ code: 'FTLP', vehicleIdx: 2, lapTime: 91.5 }));
    expect(fastest?.event).toEqual({ code: 'FTLP', vehicleIdx: 2, lapTime: 91.5 });
    expect(decodePacket(encodeEvent({ code: 'CHQF' }))?.event).toEqual({ code: 'CHQF' });
  });

  it('ignore other formats, wrong sizes and packets it does not read', () => {
    const lap = encodePacket('lapData', {});
    expect(decodePacket(lap)).toBeDefined();
    expect(decodePacket(lap.subarray(0, 1284))).toBeUndefined();
    expect(decodePacket(encodePacket('lapData', {}, { packetFormat: 2024 }))).toBeUndefined();
    const stray = encodePacket('lapData', {});
    stray[6] = 9; // lobby info: not read
    expect(decodePacket(stray)).toBeUndefined();
    expect(decodePacket(new Uint8Array(10))).toBeUndefined();
  });
});
