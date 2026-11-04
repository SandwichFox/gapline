// A short, made-up F1 25 race as the game would send it over UDP: ten cars on an oval, lights out,
// a penalty, a yellow flag, a collision, a safety car with pit stops under it, a retirement, the
// chequered flag and the final classification. For tests and for trying game mode without the game
// (cli/game-demo.ts). The drivers are the fictional ones of the demo race.

import { DRIVERS } from '../cli/demo-data';
import { encodeEvent, encodePacket, type PacketInput } from './encode';
import type { GameEvent } from './packets';

export interface SimOptions {
  laps?: number;
  /** About how long a lap takes (ms); short so tests and demos don't wait long. */
  lapMs?: number;
  trackLength?: number;
  trackId?: number;
  uid?: bigint;
  /** Which car the player drives. */
  player?: number;
  /** A closed track to drive (the game's world x and z, metres), from the line; an oval otherwise. */
  path?: { x: number[]; z: number[] };
}

const START_MS = 3_000;
const PIT_STOP_MS = 2_500;

interface SimCar {
  dist: number;
  speed: number;
  lap: number;
  lapStart: number;
  lastLap: number;
  s1: number;
  s2: number;
  sector: number;
  pit: 0 | 1 | 2;
  pitUntil: number;
  stops: number;
  compound: number;
  age: number;
  finished: boolean;
  /** Order in which the car took the flag. */
  rank: number;
  retired: boolean;
  laps: number[];
  invalid: boolean;
}

export class GameSim {
  readonly laps: number;
  readonly lapMs: number;
  readonly length: number;
  readonly trackId: number;
  readonly uid: bigint;
  readonly player: number;
  /** Where a car is `frac` of the way round the lap (world x, z). */
  private readonly at: (frac: number) => [number, number];
  private readonly cars: SimCar[];
  private frame = 0;
  private events: GameEvent[] = [];
  private sc = 0;
  private yellow = false;
  private historyCar = 0;
  private finishedAt?: number;
  private readonly fired = new Set<string>();
  done = false;

  constructor(o: SimOptions = {}) {
    this.laps = o.laps ?? 5;
    this.lapMs = o.lapMs ?? 20_000;
    this.length = o.trackLength ?? 4_000;
    this.trackId = o.trackId ?? 26;
    this.uid = o.uid ?? 0x5eed_f125_0000_0001n;
    this.player = o.player ?? 0;
    // An oval of about 4 km, 1.4 km by 0.6 km, unless a track is given.
    this.at = o.path
      ? along(o.path)
      : (frac) => [700 * Math.sin(frac * 2 * Math.PI), 300 * Math.cos(frac * 2 * Math.PI)];
    this.cars = DRIVERS.map((d, i) => ({
      dist: -10 * (i + 1),
      // m/ms: the leader laps in lapMs, the rest a little slower (from the demo race's pace).
      speed: this.length / (this.lapMs * (1 + d.pace / 30_000)),
      lap: 1,
      lapStart: START_MS,
      lastLap: 0,
      s1: 0,
      s2: 0,
      sector: 0,
      pit: 0,
      pitUntil: 0,
      stops: 0,
      compound: 17,
      age: 0,
      finished: false,
      rank: 0,
      retired: false,
      laps: [],
      invalid: false,
    }));
  }

  /** Session time (ms) when the leader starts lap `n`, roughly. */
  lapAt(n: number): number {
    return START_MS + (n - 1) * this.lapMs;
  }

  private once(key: string, when: boolean, fn: () => void): void {
    if (when && !this.fired.has(key)) {
      this.fired.add(key);
      fn();
    }
  }

  /** Advances to session time `ms` (call every `dt` ms) and returns the packets sent then. */
  tick(ms: number, dt = 50): Uint8Array[] {
    this.frame++;
    const header = {
      sessionUID: this.uid,
      sessionTime: ms / 1000,
      frameIdentifier: this.frame,
      overallFrameIdentifier: this.frame,
      playerCarIndex: this.player,
    };
    this.advance(ms, dt);
    const out: Uint8Array[] = [];
    if (this.frame === 1 || this.frame % 100 === 0)
      out.push(encodePacket('participants', this.participants(), header));
    if (this.frame === 1 || this.frame % 10 === 0) out.push(encodePacket('session', this.session(), header));
    out.push(encodePacket('lapData', this.lapData(ms), header));
    out.push(encodePacket('motion', this.motion(), header));
    out.push(encodePacket('carTelemetry', this.telemetry(), header));
    if (this.frame === 1 || this.frame % 20 === 0)
      out.push(encodePacket('carSetups', this.setupData(), header));
    out.push(encodePacket('carStatus', this.status(), header));
    if (this.frame % 2 === 0) out.push(encodePacket('carDamage', this.damage(), header));
    out.push(encodePacket('sessionHistory', this.history(), header));
    for (const e of this.events.splice(0)) out.push(encodeEvent(e, header));
    if (this.finishedAt !== undefined)
      out.push(encodePacket('finalClassification', this.classification(), header));
    return out;
  }

  private advance(ms: number, dt: number): void {
    const L = this.length;
    const leader = Math.max(...this.cars.map((c) => c.dist));
    const leaderLap = Math.floor(leader / L) + 1;
    for (let n = 1; n <= 5; n++)
      this.once(`light${n}`, ms >= n * 500, () => this.events.push({ code: 'STLG', numLights: n }));
    this.once('lgot', ms >= START_MS, () => this.events.push({ code: 'LGOT' }));
    this.once('drse', leaderLap >= 2, () => this.events.push({ code: 'DRSE' }));
    // A time penalty for leaving the track and gaining an advantage, mid lap 2.
    this.once('pena', leader >= 1.5 * L, () =>
      this.events.push({
        code: 'PENA',
        penaltyType: 4,
        infringementType: 7,
        vehicleIdx: 1,
        otherVehicleIdx: 255,
        time: 5,
        lapNum: 2,
        placesGained: 0,
      }),
    );
    this.once('yellow', leader >= 1.7 * L, () => (this.yellow = true));
    this.once('clear', leader >= 1.9 * L, () => (this.yellow = false));
    this.once('coll', leader >= 2.2 * L, () =>
      this.events.push({ code: 'COLL', vehicle1Idx: 6, vehicle2Idx: 7 }),
    );
    // Safety car through lap 3; two cars stop under it.
    this.once('sc', leaderLap >= 3, () => {
      this.sc = 1;
      this.events.push({ code: 'SCAR', safetyCarType: 1, eventType: 0 });
    });
    this.once('scin', leaderLap >= 3 && leader % L > 0.6 * L, () =>
      this.events.push({ code: 'SCAR', safetyCarType: 1, eventType: 1 }),
    );
    this.once('scend', leaderLap >= 4, () => {
      this.sc = 0;
      this.events.push({ code: 'SCAR', safetyCarType: 1, eventType: 2 });
      this.events.push({ code: 'SCAR', safetyCarType: 1, eventType: 3 });
    });
    // A car retires on lap 4.
    this.once('rtmt', leader >= 3.5 * L, () => {
      this.cars[8]!.retired = true;
      this.events.push({ code: 'RTMT', vehicleIdx: 8, reason: 8 });
    });

    if (ms < START_MS) return;
    this.cars.forEach((c, i) => {
      if (c.finished || c.retired) return;
      if (c.pit === 2) {
        if (ms < c.pitUntil) return;
        c.pit = 1;
        c.stops++;
        c.compound = 18;
        c.age = 0;
      }
      // A little slower or faster from lap to lap, the same every run.
      const wobble = 1 + 0.01 * Math.sin(c.lap * 2.3 + i);
      const speed = c.speed * wobble * (this.sc ? 0.6 : 1) * (c.pit ? 0.4 : 1);
      const before = c.dist;
      c.dist += speed * dt;
      const lapDist = ((c.dist % L) + L) % L;
      // Into the pits at the end of lap 3, under the safety car.
      if ((i === 2 || i === 5) && c.lap === 3 && !c.stops && !c.pit && lapDist > L - 150) c.pit = 1;
      if (c.pit === 1 && c.stops && lapDist > 150 && lapDist < L / 2) c.pit = 0;
      const sector = lapDist < L / 3 ? 0 : lapDist < (2 * L) / 3 ? 1 : 2;
      const lapTime = ms - c.lapStart;
      if (sector === 1 && c.sector === 0) c.s1 = lapTime;
      if (sector === 2 && c.sector === 1) c.s2 = lapTime - c.s1;
      c.sector = sector;
      if (c.dist >= 0 && Math.floor(c.dist / L) > Math.floor(Math.max(0, before) / L) && before >= 0) {
        c.lastLap = lapTime;
        c.laps.push(lapTime);
        c.lapStart = ms;
        c.lap++;
        c.age++;
        c.invalid = false;
        if (c.pit === 1 && !c.stops) {
          c.pit = 2;
          c.pitUntil = ms + PIT_STOP_MS;
        }
        if (c.lap > this.laps) {
          c.finished = true;
          c.rank = this.cars.filter((x) => x.finished).length;
          this.once('chqf', true, () => this.events.push({ code: 'CHQF' }));
        }
      }
      if (i === 1 && c.lap === 2 && lapDist > L / 2) c.invalid = true;
    });
    if (this.cars.every((c) => c.finished || c.retired)) {
      this.finishedAt ??= ms;
      this.once('send', ms >= this.finishedAt + 2_000, () => {
        this.events.push({ code: 'SEND' });
        this.done = true;
      });
    }
  }

  /** Running order: those who took the flag in the order they did, then by distance. */
  private order(): number[] {
    const score = (c: SimCar) => (c.retired ? -Infinity : c.finished ? 1e9 - c.rank : c.dist);
    return this.cars
      .map((c, i) => ({ i, d: score(c) }))
      .sort((a, b) => b.d - a.d)
      .map((x) => x.i);
  }

  private participants(): PacketInput<'participants'> {
    return {
      numActiveCars: this.cars.length,
      participants: DRIVERS.map((d, i) => ({
        aiControlled: i === this.player ? 0 : 1,
        driverId: i === this.player ? 255 : i,
        teamId: Math.floor(i / 2),
        raceNumber: Number(d.num),
        nationality: 1,
        name: `${d.first} ${d.last}`,
        // One online player keeps their telemetry private.
        yourTelemetry: i === 9 ? 0 : 1,
        showOnlineNames: 1,
        platform: 1,
      })),
    };
  }

  private session(): PacketInput<'session'> {
    const L = this.length;
    return {
      weather: 1,
      trackTemperature: 38,
      airTemperature: 24,
      totalLaps: this.laps,
      trackLength: L,
      sessionType: 15,
      trackId: this.trackId,
      formula: 0,
      sessionTimeLeft: 3600,
      sessionDuration: 3600,
      pitSpeedLimit: 80,
      numMarshalZones: 4,
      marshalZones: [0, 0.25, 0.5, 0.75].map((zoneStart, i) => ({
        zoneStart,
        zoneFlag: this.yellow && i === 2 ? 3 : 0,
      })),
      safetyCarStatus: this.sc,
      weekendStructure: [1, 5, 15],
      sector2LapDistanceStart: L / 3,
      sector3LapDistanceStart: (2 * L) / 3,
    };
  }

  private lapData(ms: number): PacketInput<'lapData'> {
    const L = this.length;
    const order = this.order();
    const lead = this.cars[order[0]!]!;
    return {
      lapData: this.cars.map((c, i) => {
        const pos = order.indexOf(i) + 1;
        const ahead = pos > 1 ? this.cars[order[pos - 2]!]! : c;
        const gapMs = (d: number) => Math.max(0, Math.round(d / c.speed));
        const toLeader = gapMs(lead.dist - c.dist);
        const toAhead = gapMs(ahead.dist - c.dist);
        const lapTime = ms < START_MS ? 0 : ms - c.lapStart;
        return {
          lastLapTimeInMS: c.lastLap,
          currentLapTimeInMS: lapTime,
          sector1TimeMSPart: c.sector >= 1 ? c.s1 % 60_000 : 0,
          sector1TimeMinutesPart: c.sector >= 1 ? Math.floor(c.s1 / 60_000) : 0,
          sector2TimeMSPart: c.sector >= 2 ? c.s2 % 60_000 : 0,
          sector2TimeMinutesPart: c.sector >= 2 ? Math.floor(c.s2 / 60_000) : 0,
          deltaToCarInFrontMSPart: toAhead % 60_000,
          deltaToCarInFrontMinutesPart: Math.floor(toAhead / 60_000),
          deltaToRaceLeaderMSPart: toLeader % 60_000,
          deltaToRaceLeaderMinutesPart: Math.floor(toLeader / 60_000),
          lapDistance: c.dist < 0 ? c.dist : c.dist % L,
          totalDistance: c.dist,
          carPosition: pos,
          currentLapNum: Math.min(c.lap, this.laps),
          pitStatus: c.pit,
          numPitStops: c.stops,
          sector: c.sector,
          currentLapInvalid: c.invalid ? 1 : 0,
          penalties: i === 1 && this.fired.has('pena') ? 5 : 0,
          gridPosition: i + 1,
          driverStatus: c.pit ? 2 : 4,
          resultStatus: c.retired ? 7 : c.finished ? 3 : 2,
          speedTrapFastestSpeed: ms > this.lapAt(2) ? 300 + i : 0,
          speedTrapFastestLap: ms > this.lapAt(2) ? 1 : 255,
        };
      }),
    };
  }

  private motion(): PacketInput<'motion'> {
    const L = this.length;
    return {
      carMotionData: this.cars.map((c) => {
        const [x, z] = this.at((((c.dist % L) + L) % L) / L);
        return { worldPositionX: x, worldPositionY: 2, worldPositionZ: z };
      }),
    };
  }

  private telemetry(): PacketInput<'carTelemetry'> {
    return {
      carTelemetryData: this.cars.map((c) => {
        const moving = !c.finished && !c.retired && c.pit !== 2;
        const kmh = moving ? Math.round(c.speed * 3_600 * (this.sc ? 0.6 : 1) * (c.pit ? 0.4 : 1)) : 0;
        const braking = moving && (c.dist % this.length) % 1000 > 900;
        return {
          speed: kmh,
          throttle: braking ? 0 : moving ? 1 : 0,
          brake: braking ? 0.8 : 0,
          gear: moving ? Math.min(8, Math.max(1, Math.round(kmh / 40))) : 0,
          engineRPM: moving ? 9_000 + (kmh % 40) * 50 : 4_000,
          drs: moving && !this.sc && c.lap >= 2 && c.dist % this.length < 500 ? 1 : 0,
          brakesTemperature: [520, 520, 610, 610],
          tyresSurfaceTemperature: [95, 96, 101, 100],
          tyresInnerTemperature: [103, 104, 108, 107],
          engineTemperature: 108,
          tyresPressure: [21.5, 21.5, 23.1, 23.1],
        };
      }),
    };
  }

  /** Every car drives with the same made-up setup, as the game sends it for the cars it shows. */
  private setupData(): PacketInput<'carSetups'> {
    return {
      carSetups: this.cars.map(() => ({
        frontWing: 25,
        rearWing: 30,
        onThrottle: 60,
        offThrottle: 50,
        frontCamber: -2.9,
        rearCamber: -1.5,
        frontToe: 0.05,
        rearToe: 0.2,
        frontSuspension: 21,
        rearSuspension: 6,
        frontAntiRollBar: 10,
        rearAntiRollBar: 8,
        frontSuspensionHeight: 15,
        rearSuspensionHeight: 40,
        brakePressure: 98,
        brakeBias: 56,
        engineBraking: 50,
        rearLeftTyrePressure: 22.5,
        rearRightTyrePressure: 22.5,
        frontLeftTyrePressure: 25.1,
        frontRightTyrePressure: 25.1,
        ballast: 6,
        fuelLoad: 30,
      })),
    };
  }

  private status(): PacketInput<'carStatus'> {
    return {
      carStatusData: this.cars.map((c) => ({
        fuelMix: 1,
        fuelInTank: Math.max(0, 30 - (c.lap - 1) * 1.6),
        fuelCapacity: 110,
        fuelRemainingLaps: 1.2 - c.lap * 0.1,
        maxRPM: 13_000,
        idleRPM: 4_000,
        maxGears: 8,
        drsAllowed: c.lap >= 2 && !this.sc ? 1 : 0,
        actualTyreCompound: c.compound === 18 ? 19 : 18,
        visualTyreCompound: c.compound,
        tyresAgeLaps: c.age,
        ersStoreEnergy: 2_400_000,
        ersDeployMode: 1,
        ersHarvestedThisLapMGUK: 500_000,
        ersHarvestedThisLapMGUH: 300_000,
        ersDeployedThisLap: 900_000,
      })),
    };
  }

  private damage(): PacketInput<'carDamage'> {
    return {
      carDamageData: this.cars.map((c, i) => ({
        tyresWear: [c.age * 3, c.age * 3, c.age * 3.5, c.age * 3.5],
        frontLeftWingDamage: this.fired.has('coll') && i === 6 ? 25 : 0,
        engineICEWear: 12,
        gearBoxDamage: 4,
      })),
    };
  }

  private history(): PacketInput<'sessionHistory'> {
    const i = this.historyCar++ % this.cars.length;
    const c = this.cars[i]!;
    const best = c.laps.length ? c.laps.indexOf(Math.min(...c.laps)) + 1 : 0;
    return {
      carIdx: i,
      numLaps: c.laps.length,
      numTyreStints: c.stops + 1,
      bestLapTimeLapNum: best,
      lapHistoryData: c.laps.map((ms) => ({ lapTimeInMS: ms, lapValidBitFlags: 15 })),
      tyreStintsHistoryData: [
        { endLap: c.stops ? 3 : 255, tyreActualCompound: 18, tyreVisualCompound: 17 },
        ...(c.stops ? [{ endLap: 255, tyreActualCompound: 19, tyreVisualCompound: 18 }] : []),
      ],
    };
  }

  private classification(): PacketInput<'finalClassification'> {
    const order = this.order();
    return {
      numCars: this.cars.length,
      classificationData: this.cars.map((c, i) => {
        const total = c.laps.reduce((a, b) => a + b, 0) / 1000;
        return {
          position: order.indexOf(i) + 1,
          numLaps: c.laps.length,
          gridPosition: i + 1,
          numPitStops: c.stops,
          resultStatus: c.retired ? 7 : 3,
          bestLapTimeInMS: c.laps.length ? Math.min(...c.laps) : 0,
          totalRaceTime: total,
          penaltiesTime: i === 1 ? 5 : 0,
          numTyreStints: c.stops + 1,
        };
      }),
    };
  }
}

/** Positions round a closed path by distance travelled. */
function along(path: { x: number[]; z: number[] }): (frac: number) => [number, number] {
  const n = path.x.length;
  const cum = [0];
  for (let i = 1; i <= n; i++)
    cum.push(cum[i - 1]! + Math.hypot(path.x[i % n]! - path.x[i - 1]!, path.z[i % n]! - path.z[i - 1]!));
  const total = cum[n]!;
  return (frac) => {
    const d = frac * total;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= d) lo = mid;
      else hi = mid - 1;
    }
    const f = (d - cum[lo]!) / (cum[lo + 1]! - cum[lo]! || 1);
    const j = (lo + 1) % n;
    return [path.x[lo]! + (path.x[j]! - path.x[lo]!) * f, path.z[lo]! + (path.z[j]! - path.z[lo]!) * f];
  };
}
