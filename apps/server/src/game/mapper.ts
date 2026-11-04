// One F1 25 session (one session UID) as F1's live feed would describe it: the game's packets go
// in, feed events come out (DriverList, TimingData, TimingAppData, RaceControlMessages, telemetry
// …), so everything that reads the feed works on game sessions. The game repeats its state many
// times a second; the session keeps the latest, and every flush emits only what changed, at about
// the rates of F1's feed.

import {
  formatLapTime,
  isRaceLike,
  sessionKind,
  type CarSample,
  type FeedEvent,
  type GameCar,
  type GameCircuitFit,
  type GameSetup,
  type GameTrack,
  type PosSample,
  type SessionMeta,
} from '@gapline/core';
import {
  ACTUAL_COMPOUND,
  OUT,
  PENALTY,
  RETIREMENT,
  TEAMS,
  VISUAL_COMPOUND,
  infringementText,
  isLapInvalidation,
  sessionOf,
  trackOf,
} from './constants';
import { fitCircuit, MIN_SPAN } from './align';
import { sessionIdOf, type GameEvent, type Header, type Packet } from './packets';
import type {
  CarDamageData,
  CarMotionData,
  CarSetupData,
  CarStatusData,
  CarTelemetryData,
  LapData,
  PacketFinalClassificationData,
  PacketSessionData,
  PacketSessionHistoryData,
  ParticipantData,
} from './spec';
import type { Read } from './struct';
import { TrackLearner, type TrackStore } from './track';

type Lap = Read<typeof LapData>;
type Session = Read<typeof PacketSessionData>;
type Participant = Read<typeof ParticipantData>;
type Status = Read<typeof CarStatusData>;
type Damage = Read<typeof CarDamageData>;
type Telemetry = Read<typeof CarTelemetryData>;

/** How often timing, car status, the clock and the weather are sent (ms). */
const TIMING_MS = 500;
const STATUS_MS = 1000;
const CLOCK_MS = 5000;
const WEATHER_MS = 30_000;
/** Telemetry and positions per car: a sample every this many ms (5 Hz). */
const SAMPLE_MS = 200;
/** The same collision is reported once in this long. */
const COLLISION_MS = 30_000;

const TRACK_STATUS: Record<string, string> = {
  '1': 'AllClear',
  '2': 'Yellow',
  '4': 'SCDeployed',
  '5': 'Red',
  '6': 'VSCDeployed',
  '7': 'VSCEnding',
};

const iso = (t: number) => new Date(t).toISOString().slice(0, 19);
const plus = (ms: number) => `+${(ms / 1000).toFixed(3)}`;
const seconds = (ms: number) => (ms < 60_000 ? (ms / 1000).toFixed(3) : formatLapTime(ms));
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const msOf = (minutes: number, ms: number) => minutes * 60_000 + ms;

function clockOf(s: number): string {
  const p = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${p(s / 3600)}:${p((s % 3600) / 60)}:${p(s % 60)}`;
}

/** Three letters from the surname, as on timing screens. */
export function tlaOf(name: string, fallback: string): string {
  const last = name.trim().split(/\s+/).at(-1) ?? '';
  const letters = last
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  return letters.length >= 3 ? letters.slice(0, 3) : fallback;
}

/** Changes from `prev` to `next`, or undefined if none; arrays are replaced whole. */
export function diff(prev: unknown, next: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (isObj(prev) && isObj(next)) {
    const out: Record<string, unknown> = {};
    let any = false;
    for (const k of Object.keys(next)) {
      const d = diff(prev[k], next[k]);
      if (d !== undefined) {
        out[k] = d;
        any = true;
      }
    }
    return any ? out : undefined;
  }
  return JSON.stringify(prev) === JSON.stringify(next) ? undefined : next;
}

interface Stint {
  Compound: string;
  New: string;
  StartLaps: number;
  TotalLaps: number;
}

interface Car {
  bestLap: number;
  bestLapNum?: number;
  lastLap?: { Value: string; PersonalFastest: boolean; OverallFastest: boolean };
  bestSectors: number[];
  /** This lap's sectors 1 and 2 (ms), to work out sector 3 at the line. */
  s1?: number;
  s2?: number;
  sectors: { Value: string; PersonalFastest?: boolean; OverallFastest?: boolean }[];
  pitOut: boolean;
  stints: Stint[];
  lastCarSample: number;
  lastPosSample: number;
  /** Seconds of the last stop-go penalty, for the "served" message. */
  stopGo: number;
}

const newCar = (): Car => ({
  bestLap: Infinity,
  bestSectors: [Infinity, Infinity, Infinity],
  sectors: [{ Value: '' }, { Value: '' }, { Value: '' }],
  pitOut: false,
  stints: [],
  lastCarSample: 0,
  lastPosSample: 0,
  stopGo: 10,
});

/** A real circuit's outline (MultiViewer), to fit onto the game's coordinates for the map. */
export interface RealCircuit {
  key: number;
  year: number;
  x: number[];
  y: number[];
}

/** How much of the lap the cars must have driven for each try at fitting the real circuit. */
const FIT_AT = [MIN_SPAN, 0.45, 0.6, 0.8, 1];

export interface GameSessionOptions {
  tracks?: TrackStore;
  /** The real circuit of a game track, if it has one. */
  circuit?(trackId: number): Promise<RealCircuit | undefined>;
  /** The session is known (track, type, drivers): its timeline can start. */
  onReady?(meta: SessionMeta): void;
}

export class GameSession {
  readonly id: string;
  meta?: SessionMeta;
  player = 255;
  private session?: Session;
  private participants: Participant[] = [];
  private numActive = 0;
  private laps: (Lap | undefined)[] = [];
  private statuses: Status[] = [];
  private damages: Damage[] = [];
  private setups: Read<typeof CarSetupData>[] = [];
  private telemetry: Telemetry[] = [];
  private classification?: Read<typeof PacketFinalClassificationData>;
  private readonly cars: Car[] = Array.from({ length: 22 }, newCar);
  private keys: string[] = [];
  private overallBest = Infinity;
  private readonly bestSectors = [Infinity, Infinity, Infinity];
  private carBatch: Record<string, CarSample[]> = {};
  private posBatch: Record<string, PosSample[]> = {};
  private readonly sent = new Map<string, unknown>();
  private rc = 0;
  private readonly flags = {
    started: false,
    finished: false,
    finalised: false,
    red: false,
    vscEnding: false,
  };
  private zones: number[] = [];
  private learner?: TrackLearner;
  private trackSent = 0;
  /** The last GameTrack sent (stored or learned). */
  private track?: GameTrack;
  private real?: RealCircuit;
  private fit?: GameCircuitFit;
  private nextFit = FIT_AT[0]!;
  private readonly last = { timing: 0, status: 0, clock: 0, weather: 0, paused: -1 };
  private readonly collisions = new Map<string, number>();

  constructor(
    header: Header,
    private readonly emit: (ev: FeedEvent) => void,
    private readonly opts: GameSessionOptions = {},
  ) {
    this.id = sessionIdOf(header);
    this.player = header.playerCarIndex;
  }

  get ready(): boolean {
    return this.meta !== undefined;
  }

  get race(): boolean {
    return this.meta ? isRaceLike(this.meta.kind) : false;
  }

  handle(p: Packet, t: number): void {
    this.player = p.data.header.playerCarIndex;
    switch (p.kind) {
      case 'session':
        this.onSession(p.data, t);
        break;
      case 'participants':
        this.participants = p.data.participants;
        this.numActive = p.data.numActiveCars;
        this.assignKeys();
        break;
      case 'lapData':
        this.onLaps(p.data.lapData);
        break;
      case 'motion':
        this.onMotion(p.data.carMotionData, t);
        break;
      case 'carTelemetry':
        this.onTelemetry(p.data.carTelemetryData, t);
        break;
      case 'carStatus':
        this.statuses = p.data.carStatusData;
        this.onStatus();
        break;
      case 'carSetups':
        this.setups = p.data.carSetups;
        break;
      case 'carDamage':
        this.damages = p.data.carDamageData;
        break;
      case 'sessionHistory':
        this.onHistory(p.data);
        break;
      case 'finalClassification':
        this.classification = p.data;
        break;
      case 'event':
        if (p.event) this.onEvent(p.event, t);
        break;
    }
    if (!this.ready) this.tryStart(t);
  }

  /** Sends what changed since the last flush (call every few hundred ms). */
  flush(t: number): void {
    if (!this.ready) return;
    if (Object.keys(this.carBatch).length) {
      this.emit({ t, topic: 'TelemetryCar', data: this.carBatch });
      this.carBatch = {};
    }
    if (Object.keys(this.posBatch).length) {
      this.emit({ t, topic: 'TelemetryPos', data: this.posBatch });
      this.posBatch = {};
    }
    if (t - this.last.timing >= TIMING_MS) {
      this.last.timing = t;
      this.putTiming(t);
    }
    if (t - this.last.status >= STATUS_MS) {
      this.last.status = t;
      this.put(t, 'GameCarStatus', { Cars: this.carStatus() });
      this.putSetup(t);
      this.putTrack(t);
    }
    const paused = this.session?.gamePaused ?? 0;
    if (t - this.last.clock >= CLOCK_MS || paused !== this.last.paused) {
      this.last.clock = t;
      this.last.paused = paused;
      this.put(t, 'ExtrapolatedClock', this.clock(t));
    }
    if (t - this.last.weather >= WEATHER_MS) {
      this.last.weather = t;
      this.put(t, 'WeatherData', this.weather());
    }
  }

  private active(): number[] {
    return Array.from({ length: Math.min(this.numActive, this.participants.length) }, (_, i) => i);
  }

  private assignKeys(): void {
    const used = new Set<string>();
    this.keys = this.participants.map((p, i) => {
      let key = String(p.raceNumber);
      if (!p.raceNumber || used.has(key)) key = String(100 + i);
      used.add(key);
      return key;
    });
  }

  private label(i: number): string {
    const p = this.participants[i];
    return `CAR ${p?.raceNumber ?? this.keys[i]} (${tlaOf(p?.name ?? '', `P${i}`)})`;
  }

  private tryStart(t: number): void {
    const s = this.session;
    if (!s || !this.numActive || !this.laps.length) return;
    const track = trackOf(s.trackId);
    const kind = sessionOf(s.sessionType, s.weekendStructure);
    this.meta = {
      id: this.id,
      key: Number(BigInt.asUintN(31, BigInt(`0x${this.id.slice(5)}`))),
      year: new Date(t).getUTCFullYear(),
      meetingName: `${track.gp} (F1 25)`,
      officialName: `${track.gp} · F1 25`,
      sessionName: kind.name,
      sessionType: kind.type,
      kind: sessionKind(kind.type, kind.name),
      circuitName: track.circuit,
      country: track.country,
      location: track.circuit,
      start: new Date(t).toISOString(),
      gmtOffset: '00:00:00',
    };
    // Joined part way: a session already under way counts as started.
    const leaderLap = Math.max(0, ...this.laps.map((l) => l?.currentLapNum ?? 0));
    if (this.race ? leaderLap >= 2 : s.sessionTimeLeft < s.sessionDuration - 5) this.flags.started = true;
    this.opts.onReady?.(this.meta);
    this.put(t, 'SessionInfo', {
      Key: this.meta.key,
      Type: kind.type,
      Name: kind.name,
      StartDate: iso(t),
      GmtOffset: '00:00:00',
      Meeting: {
        Name: track.gp,
        OfficialName: `${track.gp} · F1 25`,
        Location: track.circuit,
        Country: { Name: track.country },
        Circuit: { ShortName: track.circuit },
      },
      Game: { Title: 'F1 25', TrackId: s.trackId },
    });
    this.put(t, 'RaceControlMessages', { Messages: [] });
    this.putTiming(t);
    this.put(t, 'ExtrapolatedClock', this.clock(t));
    this.put(t, 'WeatherData', this.weather());
    this.put(t, 'GameCarStatus', { Cars: this.carStatus() });
    void this.loadTrack(s.trackId, s.trackLength);
  }

  /**
   * The track as known from earlier sessions, and the real circuit to fit if it isn't fitted yet.
   * A stored track that is fitted is taken even if this session learned its own first (a disk
   * slower than a lap), as long as that one isn't fitted.
   */
  private async loadTrack(trackId: number, length: number): Promise<void> {
    const stored = await this.opts.tracks?.load(trackId, length);
    if (stored && (!this.track || (stored.Circuit && !this.fit))) {
      this.track = stored;
      this.trackSent = stored.Coverage ?? 1;
      this.fit = stored.Circuit;
      this.put(Date.now(), 'GameTrack', stored, true);
    }
    if (!this.fit && this.opts.circuit) this.real = await this.opts.circuit(trackId).catch(() => undefined);
  }

  /** Emits a topic: whole the first time, then only what changed. */
  private put(t: number, topic: FeedEvent['topic'], data: unknown, replace = false): void {
    // A copy: the cars' state changes in place, and what was sent must stay as it was.
    const value: unknown = structuredClone(data);
    if (replace || !this.sent.has(topic)) {
      this.emit({ t, topic, data: value, full: true });
    } else {
      const d = diff(this.sent.get(topic), value);
      if (d === undefined) return;
      this.emit({ t, topic, data: d });
    }
    this.sent.set(topic, value);
  }

  private message(t: number, m: Record<string, unknown>): void {
    if (!this.ready) return;
    const lap = Math.max(1, ...this.laps.map((l) => l?.currentLapNum ?? 0));
    this.emit({
      t,
      topic: 'RaceControlMessages',
      data: { Messages: { [this.rc++]: { Utc: iso(t), Lap: lap, ...m } } },
    });
  }

  private onSession(s: Session, t: number): void {
    this.session = s;
    if (!this.learner && s.trackLength > 0) this.learner = new TrackLearner(s.trackLength);
    // Yellow flags in marshal zones, as race control reports them per track sector.
    s.marshalZones.slice(0, s.numMarshalZones).forEach((z, i) => {
      const before = this.zones[i] ?? 0;
      if (z.zoneFlag === 3 && before !== 3)
        this.message(t, {
          Category: 'Flag',
          Flag: 'YELLOW',
          Scope: 'Sector',
          Sector: i + 1,
          Message: `YELLOW IN TRACK SECTOR ${i + 1}`,
        });
      if (z.zoneFlag !== 3 && before === 3)
        this.message(t, {
          Category: 'Flag',
          Flag: 'CLEAR',
          Scope: 'Sector',
          Sector: i + 1,
          Message: `CLEAR IN TRACK SECTOR ${i + 1}`,
        });
      this.zones[i] = z.zoneFlag;
    });
    if (s.safetyCarStatus !== 2) this.flags.vscEnding = false;
  }

  private onLaps(laps: Lap[]): void {
    for (const i of this.active()) {
      const l = laps[i]!;
      const prev = this.laps[i];
      const c = this.cars[i]!;
      if (prev && this.ready) {
        // A lap is done when its time comes in; the last lap of a race doesn't move the lap count on.
        const done =
          prev.currentLapNum > 0 &&
          (l.currentLapNum > prev.currentLapNum ||
            (l.lastLapTimeInMS > 0 && l.lastLapTimeInMS !== prev.lastLapTimeInMS) ||
            (l.resultStatus === 3 && prev.resultStatus === 2));
        if (done) this.lapDone(c, prev, l);
        else if (l.sector !== prev.sector) {
          if (l.sector === 1) {
            const s1 = msOf(l.sector1TimeMinutesPart, l.sector1TimeMSPart);
            if (s1 > 0) {
              c.s1 = s1;
              this.setSector(c, 0, s1);
              c.sectors[1] = { Value: '' };
              c.sectors[2] = { Value: '' };
            }
          } else if (l.sector === 2) {
            const s2 = msOf(l.sector2TimeMinutesPart, l.sector2TimeMSPart);
            if (s2 > 0) {
              c.s2 = s2;
              this.setSector(c, 1, s2);
            }
          }
        }
        if (prev.pitStatus !== 0 && l.pitStatus === 0) c.pitOut = true;
      }
      this.laps[i] = l;
    }
  }

  private lapDone(c: Car, prev: Lap, l: Lap): void {
    const ms = l.lastLapTimeInMS;
    c.pitOut = false;
    if (ms > 0) {
      const valid = !prev.currentLapInvalid;
      const personal = valid && ms < c.bestLap;
      const overall = valid && ms < this.overallBest;
      if (personal) {
        c.bestLap = ms;
        c.bestLapNum = prev.currentLapNum;
      }
      if (overall) this.overallBest = ms;
      c.lastLap = { Value: formatLapTime(ms), PersonalFastest: personal, OverallFastest: overall };
      if (c.s1 && c.s2 && ms > c.s1 + c.s2) this.setSector(c, 2, ms - c.s1 - c.s2);
    }
    c.s1 = undefined;
    c.s2 = undefined;
  }

  private setSector(c: Car, k: number, ms: number): void {
    const personal = ms < c.bestSectors[k]!;
    const overall = ms < this.bestSectors[k]!;
    if (personal) c.bestSectors[k] = ms;
    if (overall) this.bestSectors[k] = ms;
    c.sectors[k] = { Value: seconds(ms), PersonalFastest: personal, OverallFastest: overall };
  }

  private onMotion(motion: Read<typeof CarMotionData>[], t: number): void {
    for (const i of this.active()) {
      const m = motion[i]!;
      // Feed units are tenths of a metre; the game's y is up, its ground plane x/z.
      const x = Math.round(m.worldPositionX * 10);
      const y = Math.round(m.worldPositionZ * 10);
      const z = Math.round(m.worldPositionY * 10);
      const l = this.laps[i];
      if (l && l.pitStatus === 0 && l.driverStatus !== 0 && l.resultStatus === 2)
        this.learner?.add(l.lapDistance, x, y);
      const c = this.cars[i]!;
      if (!this.ready || t - c.lastPosSample < SAMPLE_MS) continue;
      c.lastPosSample = t;
      (this.posBatch[this.keys[i]!] ??= []).push([t, x, y, z]);
    }
  }

  private onTelemetry(cars: Telemetry[], t: number): void {
    this.telemetry = cars;
    if (!this.ready) return;
    for (const i of this.active()) {
      const c = this.cars[i]!;
      if (t - c.lastCarSample < SAMPLE_MS) continue;
      c.lastCarSample = t;
      const d = cars[i]!;
      const drs = d.drs ? 12 : this.statuses[i]?.drsAllowed ? 8 : 0;
      (this.carBatch[this.keys[i]!] ??= []).push([
        t,
        d.engineRPM,
        d.speed,
        d.gear,
        Math.round(d.throttle * 100),
        Math.round(d.brake * 100),
        drs,
      ]);
    }
  }

  /** Stints from the tyres fitted: a new stint when the compound changes or the tyres get younger. */
  private onStatus(): void {
    for (const i of this.active()) {
      const s = this.statuses[i];
      const compound = s && VISUAL_COMPOUND[s.visualTyreCompound];
      if (!s || !compound) continue;
      const stints = this.cars[i]!.stints;
      const cur = stints.at(-1);
      if (!cur || cur.Compound !== compound || s.tyresAgeLaps < cur.TotalLaps)
        stints.push({
          Compound: compound,
          New: s.tyresAgeLaps === 0 ? 'true' : 'false',
          StartLaps: s.tyresAgeLaps,
          TotalLaps: s.tyresAgeLaps,
        });
      else cur.TotalLaps = s.tyresAgeLaps;
    }
  }

  /** Each car's history arrives in turn: best laps and stints from before the server listened. */
  private onHistory(h: Read<typeof PacketSessionHistoryData>): void {
    const c = this.cars[h.carIdx];
    if (!c) return;
    const best = h.bestLapTimeLapNum > 0 ? h.lapHistoryData[h.bestLapTimeLapNum - 1]?.lapTimeInMS : 0;
    if (best && best < c.bestLap) {
      c.bestLap = best;
      c.bestLapNum = h.bestLapTimeLapNum;
      this.overallBest = Math.min(this.overallBest, best);
    }
    if (c.stints.length || !h.numTyreStints) return;
    let start = 0;
    const lap = this.laps[h.carIdx]?.currentLapNum ?? 0;
    for (const s of h.tyreStintsHistoryData.slice(0, h.numTyreStints)) {
      const compound = VISUAL_COMPOUND[s.tyreVisualCompound];
      const end = s.endLap === 255 ? Math.max(start, lap - 1) : s.endLap;
      if (compound) c.stints.push({ Compound: compound, New: 'true', StartLaps: 0, TotalLaps: end - start });
      start = end;
    }
  }

  private onEvent(e: GameEvent, t: number): void {
    switch (e.code) {
      case 'SSTA':
        if (!this.race) this.flags.started = true;
        this.message(t, {
          Category: 'Flag',
          Flag: 'GREEN',
          Scope: 'Track',
          Message: 'GREEN LIGHT - PIT EXIT OPEN',
        });
        return;
      case 'LGOT':
        this.flags.started = true;
        this.flags.red = false;
        return;
      case 'CHQF':
        this.flags.finished = true;
        this.message(t, { Category: 'Flag', Flag: 'CHEQUERED', Scope: 'Track', Message: 'CHEQUERED FLAG' });
        return;
      case 'SEND':
        this.flags.finished = true;
        this.flags.finalised = true;
        return;
      case 'RDFL':
        this.flags.red = true;
        this.message(t, { Category: 'Flag', Flag: 'RED', Scope: 'Track', Message: 'RED FLAG' });
        return;
      case 'DRSE':
        this.message(t, { Category: 'Drs', Status: 'ENABLED', Message: 'DRS ENABLED' });
        return;
      case 'DRSD':
        this.message(t, { Category: 'Drs', Status: 'DISABLED', Message: 'DRS DISABLED' });
        return;
      case 'SCAR':
        return this.safetyCar(e.safetyCarType, e.eventType, t);
      case 'PENA':
        return this.penalty(e, t);
      case 'DTSV':
        this.message(t, {
          Category: 'Other',
          Message: `FIA STEWARDS: PENALTY SERVED - DRIVE THROUGH PENALTY FOR ${this.label(e.vehicleIdx)}`,
        });
        return;
      case 'SGSV':
        this.message(t, {
          Category: 'Other',
          Message: `FIA STEWARDS: PENALTY SERVED - ${this.cars[e.vehicleIdx]?.stopGo ?? 10} SECOND STOP/GO PENALTY FOR ${this.label(e.vehicleIdx)}`,
        });
        return;
      case 'RTMT': {
        const why = RETIREMENT[e.reason];
        this.message(t, {
          Category: 'Other',
          Message: `${this.label(e.vehicleIdx)} RETIRED${why ? ` - ${why}` : ''}`,
        });
        return;
      }
      case 'COLL': {
        if (!this.race) return;
        const pair = [e.vehicle1Idx, e.vehicle2Idx].sort((a, b) => a - b);
        const key = pair.join('-');
        if (t - (this.collisions.get(key) ?? -Infinity) < COLLISION_MS) return;
        this.collisions.set(key, t);
        const [a, b] = pair.map((i) => this.label(i).replace(/^CAR /, ''));
        this.message(t, {
          Category: 'Other',
          Message: `INCIDENT INVOLVING CARS ${a} AND ${b} NOTED - COLLISION`,
        });
        return;
      }
    }
  }

  private safetyCar(type: number, event: number, t: number): void {
    const vsc = type === 2;
    if (type !== 1 && !vsc) return;
    if (event === 0)
      this.message(t, {
        Category: 'SafetyCar',
        Status: 'DEPLOYED',
        Mode: vsc ? 'VIRTUAL SAFETY CAR' : 'SAFETY CAR',
        Message: vsc ? 'VIRTUAL SAFETY CAR DEPLOYED' : 'SAFETY CAR DEPLOYED',
      });
    else if (event === 1) {
      if (vsc) this.flags.vscEnding = true;
      this.message(t, {
        Category: 'SafetyCar',
        Status: vsc ? 'ENDING' : 'IN THIS LAP',
        Mode: vsc ? 'VIRTUAL SAFETY CAR' : 'SAFETY CAR',
        Message: vsc ? 'VIRTUAL SAFETY CAR ENDING' : 'SAFETY CAR IN THIS LAP',
      });
    } else if (event === 2 || event === 3) {
      this.flags.vscEnding = false;
      if (event === 3)
        this.message(t, { Category: 'Flag', Flag: 'GREEN', Scope: 'Track', Message: 'TRACK CLEAR' });
    }
  }

  private penalty(e: Extract<GameEvent, { code: 'PENA' }>, t: number): void {
    const car = this.label(e.vehicleIdx);
    const why = infringementText(e.infringementType);
    const steward = (what: string) =>
      this.message(t, {
        Category: 'Other',
        RacingNumber: this.keys[e.vehicleIdx],
        Message: `FIA STEWARDS: ${what}`,
      });
    switch (e.penaltyType) {
      case PENALTY.time:
        return steward(`${e.time} SECOND TIME PENALTY FOR ${car} - ${why}`);
      case PENALTY.driveThrough:
        return steward(`DRIVE THROUGH PENALTY FOR ${car} - ${why}`);
      case PENALTY.stopGo:
        this.cars[e.vehicleIdx]!.stopGo = e.time === 255 ? 10 : e.time;
        return steward(`${e.time === 255 ? 10 : e.time} SECOND STOP/GO PENALTY FOR ${car} - ${why}`);
      case PENALTY.grid:
        return steward(`${e.time} PLACE GRID PENALTY FOR ${car} - ${why}`);
      case PENALTY.disqualified:
        return steward(`${car} DISQUALIFIED - ${why}`);
      case PENALTY.warning:
        this.message(t, {
          Category: 'Flag',
          Flag: 'BLACK AND WHITE',
          Scope: 'Driver',
          RacingNumber: this.keys[e.vehicleIdx],
          Message: `BLACK AND WHITE FLAG FOR ${car} - ${why}`,
        });
        return;
      default:
        if (isLapInvalidation(e.penaltyType))
          this.message(t, {
            Category: 'Other',
            RacingNumber: this.keys[e.vehicleIdx],
            Message: `${car} LAP ${e.lapNum} DELETED - ${why}`,
          });
    }
  }

  private putTiming(t: number): void {
    const s = this.session!;
    const race = this.race;
    const active = this.active();
    // Started part way through a race we joined late.
    const leaderIdx = active.find((i) => this.laps[i]?.carPosition === 1);
    const leader = leaderIdx === undefined ? undefined : this.laps[leaderIdx];
    if (!this.flags.started && race && (leader?.currentLapNum ?? 0) >= 2) this.flags.started = true;

    const drivers: Record<string, unknown> = {};
    const lines: Record<string, unknown> = {};
    const app: Record<string, unknown> = {};
    const stats: Record<string, unknown> = {};
    const byPosition = new Map(active.map((i) => [this.laps[i]?.carPosition ?? 0, i]));
    const bests = active
      .filter((i) => Number.isFinite(this.cars[i]!.bestLap))
      .sort((a, b) => this.cars[a]!.bestLap - this.cars[b]!.bestLap);
    const final = this.classification;
    const winner = final?.classificationData.find((f) => f.position === 1);

    for (const i of active) {
      const p = this.participants[i]!;
      const l = this.laps[i];
      const c = this.cars[i]!;
      const key = this.keys[i]!;
      const team = TEAMS[p.teamId];
      const livery = p.numColours ? p.liveryColours[0] : undefined;
      const colour =
        team && p.teamId !== 104
          ? team.colour
          : livery
            ? [livery.red, livery.green, livery.blue].map((v) => v.toString(16).padStart(2, '0')).join('')
            : (team?.colour ?? '9CA3AF');
      const fc = final?.classificationData[i];
      const position = fc?.position || l?.carPosition || 0;
      drivers[key] = {
        RacingNumber: String(p.raceNumber || key),
        Tla: tlaOf(p.name, `P${i}`),
        FullName: p.name,
        BroadcastName: p.name.toUpperCase(),
        LastName: p.name.trim().split(/\s+/).at(-1) ?? p.name,
        TeamName: team?.name ?? `Team ${p.teamId}`,
        TeamColour: colour.toUpperCase(),
        Line: position || i + 1,
        IsPlayer: i === this.player,
      };
      if (!l) continue;
      const line: Record<string, unknown> = {
        RacingNumber: key,
        Position: position ? String(position) : '',
        Line: position || i + 1,
        ShowPosition: position > 0,
        NumberOfLaps: fc ? fc.numLaps : Math.max(0, l.currentLapNum - (l.resultStatus === 3 ? 0 : 1)),
        NumberOfPitStops: l.numPitStops,
        InPit: l.pitStatus !== 0,
        PitOut: c.pitOut,
        Retired: OUT.has(fc?.resultStatus ?? l.resultStatus),
        Stopped: false,
        LastLapTime: c.lastLap ?? { Value: '' },
        BestLapTime: Number.isFinite(c.bestLap)
          ? { Value: formatLapTime(c.bestLap), Lap: c.bestLapNum }
          : { Value: '' },
        Sectors: c.sectors,
      };
      if (l.speedTrapFastestLap !== 255 && l.speedTrapFastestSpeed > 0)
        line.Speeds = { ST: { Value: String(Math.round(l.speedTrapFastestSpeed)) } };
      if (race) {
        if (fc && winner && fc.position > 1) {
          const behind = winner.numLaps - fc.numLaps;
          const gap =
            behind > 0
              ? `${behind}L`
              : plus(
                  (fc.totalRaceTime + fc.penaltiesTime - winner.totalRaceTime - winner.penaltiesTime) * 1000,
                );
          line.GapToLeader = gap;
          line.IntervalToPositionAhead = { Value: gap, Catching: false };
        } else if (position === 1) {
          line.GapToLeader = `LAP ${l.currentLapNum}`;
          line.IntervalToPositionAhead = { Value: `LAP ${l.currentLapNum}`, Catching: false };
        } else {
          const ahead = this.laps[byPosition.get(position - 1) ?? -1];
          const lapsBehind = (other: Lap | undefined) =>
            other && s.trackLength > 0
              ? Math.floor((other.totalDistance - l.totalDistance) / s.trackLength)
              : 0;
          const toLeader = lapsBehind(leader);
          const toAhead = lapsBehind(ahead);
          line.GapToLeader =
            toLeader >= 1
              ? `${toLeader}L`
              : plus(msOf(l.deltaToRaceLeaderMinutesPart, l.deltaToRaceLeaderMSPart));
          line.IntervalToPositionAhead = {
            Value:
              toAhead >= 1
                ? `${toAhead}L`
                : plus(msOf(l.deltaToCarInFrontMinutesPart, l.deltaToCarInFrontMSPart)),
            Catching: false,
          };
        }
      } else if (Number.isFinite(c.bestLap)) {
        const rank = bests.indexOf(i);
        line.TimeDiffToFastest = rank > 0 ? plus(c.bestLap - this.cars[bests[0]!]!.bestLap) : '';
        line.TimeDiffToPositionAhead = rank > 0 ? plus(c.bestLap - this.cars[bests[rank - 1]!]!.bestLap) : '';
      }
      lines[key] = line;
      app[key] = {
        RacingNumber: key,
        ...(race && l.gridPosition ? { GridPos: String(l.gridPosition) } : {}),
        Stints: c.stints,
      };
      if (Number.isFinite(c.bestLap))
        stats[key] = {
          PersonalBestLapTime: {
            Value: formatLapTime(c.bestLap),
            Lap: c.bestLapNum,
            Position: bests.indexOf(i) + 1,
          },
        };
    }

    const part = sessionOf(s.sessionType, s.weekendStructure).part;
    this.put(t, 'DriverList', drivers);
    this.put(t, 'TimingData', { Lines: lines, ...(part ? { SessionPart: part } : {}) });
    this.put(t, 'TimingAppData', { Lines: app });
    this.put(t, 'TimingStats', { Lines: stats });
    if (race)
      this.put(t, 'LapCount', {
        CurrentLap: Math.max(1, leader?.currentLapNum ?? 1),
        TotalLaps: s.totalLaps,
      });
    const status = this.flags.red
      ? '5'
      : s.safetyCarStatus === 1
        ? '4'
        : s.safetyCarStatus === 2
          ? this.flags.vscEnding
            ? '7'
            : '6'
          : this.zones.some((z) => z === 3)
            ? '2'
            : '1';
    this.put(t, 'TrackStatus', { Status: status, Message: TRACK_STATUS[status] });
    const f = this.flags;
    this.put(t, 'SessionStatus', {
      Status: f.finalised ? 'Finalised' : f.finished ? 'Finished' : f.started ? 'Started' : 'Inactive',
    });
  }

  private clock(t: number) {
    const s = this.session!;
    const f = this.flags;
    return {
      Utc: iso(t),
      Remaining: clockOf(s.sessionTimeLeft),
      Extrapolating: f.started && !f.finished && !s.gamePaused,
    };
  }

  private weather() {
    const s = this.session!;
    return {
      AirTemp: String(s.airTemperature),
      TrackTemp: String(s.trackTemperature),
      Rainfall: s.weather >= 3 ? '1' : '0',
    };
  }

  /** The player's setup. The game sends zeros for cars whose setup isn't the player's to see. */
  private putSetup(t: number): void {
    const s = this.setups[this.player];
    if (!s || (s.fuelLoad === 0 && s.frontWing === 0 && s.rearWing === 0)) return;
    const setup: GameSetup = {
      FrontWing: s.frontWing,
      RearWing: s.rearWing,
      DiffOn: s.onThrottle,
      DiffOff: s.offThrottle,
      Camber: [round(s.frontCamber, 2), round(s.rearCamber, 2)],
      Toe: [round(s.frontToe, 2), round(s.rearToe, 2)],
      Suspension: [s.frontSuspension, s.rearSuspension],
      AntiRollBar: [s.frontAntiRollBar, s.rearAntiRollBar],
      RideHeight: [s.frontSuspensionHeight, s.rearSuspensionHeight],
      BrakePressure: s.brakePressure,
      BrakeBias: s.brakeBias,
      EngineBraking: s.engineBraking,
      TyrePressure: [
        round(s.rearLeftTyrePressure, 1),
        round(s.rearRightTyrePressure, 1),
        round(s.frontLeftTyrePressure, 1),
        round(s.frontRightTyrePressure, 1),
      ],
      Ballast: s.ballast,
      Fuel: round(s.fuelLoad, 1),
    };
    this.put(t, 'GameSetup', setup);
  }

  private carStatus(): Record<string, GameCar> {
    const out: Record<string, GameCar> = {};
    for (const i of this.active()) {
      const key = this.keys[i]!;
      const s = this.statuses[i];
      if (!s) continue;
      // Online players may keep their telemetry to themselves: the game sends zeros then.
      if (this.participants[i]!.yourTelemetry === 0 && i !== this.player) {
        out[key] = { Restricted: true };
        continue;
      }
      const d = this.damages[i];
      const tel = this.telemetry[i];
      out[key] = {
        Fuel: { Kg: round(s.fuelInTank, 2), Laps: round(s.fuelRemainingLaps, 2), Mix: s.fuelMix },
        Ers: {
          Store: round(s.ersStoreEnergy / 4e6, 3),
          Mode: s.ersDeployMode,
          Harvested: round((s.ersHarvestedThisLapMGUK + s.ersHarvestedThisLapMGUH) / 1e6, 2),
          Deployed: round(s.ersDeployedThisLap / 1e6, 2),
        },
        Drs: { Allowed: s.drsAllowed === 1, Fault: d?.drsFault === 1 },
        Tyres: {
          Compound: ACTUAL_COMPOUND[s.actualTyreCompound] ?? '',
          Visual: VISUAL_COMPOUND[s.visualTyreCompound] ?? '',
          Age: s.tyresAgeLaps,
          Wear: d ? d.tyresWear.map((w) => round(w, 1)) : [],
          Damage: d?.tyresDamage ?? [],
          Blisters: d?.tyreBlisters ?? [],
          Surface: tel?.tyresSurfaceTemperature ?? [],
          Inner: tel?.tyresInnerTemperature ?? [],
          Pressure: tel ? tel.tyresPressure.map((p) => round(p, 1)) : [],
        },
        Brakes: { Temp: tel?.brakesTemperature ?? [], Damage: d?.brakesDamage ?? [] },
        ...(d
          ? {
              Damage: {
                FrontLeftWing: d.frontLeftWingDamage,
                FrontRightWing: d.frontRightWingDamage,
                RearWing: d.rearWingDamage,
                Floor: d.floorDamage,
                Diffuser: d.diffuserDamage,
                Sidepod: d.sidepodDamage,
                Gearbox: d.gearBoxDamage,
                Engine: d.engineDamage,
                EngineBlown: d.engineBlown === 1,
                EngineSeized: d.engineSeized === 1,
              },
              Wear: {
                ICE: d.engineICEWear,
                MGUH: d.engineMGUHWear,
                MGUK: d.engineMGUKWear,
                ES: d.engineESWear,
                CE: d.engineCEWear,
                TC: d.engineTCWear,
              },
            }
          : {}),
        ...(tel ? { EngineTemp: tel.engineTemperature } : {}),
      };
    }
    return out;
  }

  /**
   * The track for the map: the real circuit fitted onto the game as soon as enough of the lap is
   * known (again as more is), and the learned outline once most of the lap is known and again
   * when all of it is.
   */
  private putTrack(t: number): void {
    const s = this.session;
    const learner = this.learner;
    if (!s || !learner) return;
    const coverage = learner.coverage;
    let fitted = false;
    if (this.real && coverage >= this.nextFit) {
      this.nextFit = FIT_AT.find((f) => f > coverage) ?? Infinity;
      const a = fitCircuit(learner.line(), this.real.x, this.real.y);
      if (a && (!this.fit || a.rms < this.fit.Rms)) {
        this.fit = {
          Key: this.real.key,
          Year: this.real.year,
          Transform: a.transform.map((v) => round(v, 6)),
          Offset: round(a.offset, 5),
          Reverse: a.reverse,
          Rms: round(a.rms, 1),
        };
        fitted = true;
      }
    }
    const learned = (coverage >= 0.95 && this.trackSent < 0.95) || (coverage >= 1 && this.trackSent < 1);
    if (!learned && !fitted) return;
    if (learned) this.trackSent = coverage >= 1 ? 1 : coverage;
    const track: GameTrack =
      learned || !this.track
        ? {
            TrackId: s.trackId,
            Length: s.trackLength,
            ...learner.outline(),
            Sectors: [s.sector2LapDistanceStart / s.trackLength, s.sector3LapDistanceStart / s.trackLength],
            Zones: s.marshalZones.slice(0, s.numMarshalZones).map((z) => z.zoneStart),
            Coverage: round(coverage, 3),
          }
        : { ...this.track };
    if (this.fit) track.Circuit = this.fit;
    this.track = track;
    this.put(t, 'GameTrack', track, true);
    if (coverage >= 1 || fitted) void this.opts.tracks?.save(track);
  }
}
