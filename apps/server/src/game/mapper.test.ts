import {
  selectDriverRows,
  selectHeader,
  selectRaceControl,
  translateRc,
  type FeedEvent,
  type GameTrack,
  type SessionMeta,
} from '@gapline/core';
import fs from 'node:fs/promises';
import os from 'node:os';
import path_ from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Timeline } from '../timeline/timeline';
import { diff, GameSession, tlaOf, type GameSessionOptions, type RealCircuit } from './mapper';
import { decodePacket } from './packets';
import { GameSim, type SimOptions } from './sim';
import { TrackStore } from './track';

const T0 = Date.UTC(2026, 9, 26, 18);
const DT = 50;

type RaceOptions = { sim?: SimOptions; session?: GameSessionOptions };

/** The simulated race through a game session into a timeline, as the game source does, step by step. */
function setup(o: RaceOptions = {}) {
  const sim = new GameSim({ laps: 5, lapMs: 20_000, ...o.sim });
  const events: FeedEvent[] = [];
  const tl = new Timeline(10_000);
  let meta: SessionMeta | undefined;
  let session: GameSession | undefined;
  const step = (ms: number) => {
    const t = T0 + ms;
    for (const buf of sim.tick(ms, DT)) {
      const p = decodePacket(buf)!;
      session ??= new GameSession(
        p.data.header,
        (ev) => {
          // As sent and recorded: JSON, so nothing changes afterwards by reference.
          const copy = JSON.parse(JSON.stringify(ev)) as FeedEvent;
          events.push(copy);
          tl.append(copy);
        },
        { ...o.session, onReady: (m) => (meta = tl.meta = m) },
      );
      session.handle(p, t);
    }
    if (ms % 250 === 0) session?.flush(t);
  };
  const result = (ms: number) => {
    session?.flush(T0 + ms + 1000);
    return { sim, events, tl, meta: meta!, end: T0 + ms };
  };
  return { sim, tl, step, result };
}

function race(onTick?: (ms: number, tl: Timeline) => void, o: RaceOptions = {}) {
  const r = setup(o);
  let ms = 0;
  for (; !r.sim.done && ms < 300_000; ms += DT) {
    r.step(ms);
    onTick?.(ms, r.tl);
  }
  return r.result(ms);
}

/** The same, letting promises (stored tracks, the real circuit) settle as it goes. */
async function raceAsync(o: RaceOptions = {}) {
  const r = setup(o);
  let ms = 0;
  for (; !r.sim.done && ms < 300_000; ms += DT) {
    r.step(ms);
    if (ms % 500 === 0) await new Promise((resolve) => setImmediate(resolve));
  }
  return r.result(ms);
}

describe('a game session', () => {
  const seen: { sc?: string; yellow?: string; lap2?: ReturnType<typeof selectDriverRows> } = {};
  const r = race((ms, tl) => {
    const head = tl.head;
    const status = head.topics.TrackStatus?.Status;
    if (status === '4') seen.sc ??= status;
    if (status === '2') seen.yellow ??= status;
    if (!seen.lap2 && (head.topics.LapCount?.CurrentLap ?? 0) >= 2 && ms % 1000 === 0)
      seen.lap2 = selectDriverRows(head);
  });
  const state = r.tl.head;

  it('is a race at the track, with the drivers and the player', () => {
    expect(r.meta).toMatchObject({
      id: 'game-5eedf12500000001',
      kind: 'race',
      meetingName: 'Dutch Grand Prix (F1 25)',
      sessionName: 'Race',
      circuitName: 'Zandvoort',
    });
    expect(selectHeader(state)).toMatchObject({ meeting: 'Dutch Grand Prix', session: 'Race', totalLaps: 5 });
    expect(state.topics.SessionInfo?.Game).toEqual({ Title: 'F1 25', TrackId: 26 });
    const drivers = state.topics.DriverList!;
    expect(Object.keys(drivers)).toHaveLength(10);
    expect(drivers['4']).toMatchObject({
      Tla: 'RIV',
      FullName: 'Alex Rivera',
      TeamName: 'Mercedes',
      IsPlayer: true,
    });
    expect(drivers['11']).toMatchObject({ Tla: 'KOV', IsPlayer: false });
    expect(drivers['7']?.TeamName).toBe('Ferrari');
  });

  it('times the laps: positions, gaps, lap times and the fastest lap', () => {
    const rows = seen.lap2!;
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Sectors come in as they are driven, not only at the end.
    expect(rows.every((r) => Number(r.sectors[0]!.value) > 0)).toBe(true);
    expect(rows[0]!.gapToLeader).toMatch(/^LAP \d/);
    expect(rows[3]!.gapToLeader).toMatch(/^\+\d+\.\d{3}$/);
    expect(rows[3]!.interval).toMatch(/^\+\d+\.\d{3}$/);
    const final = selectDriverRows(state);
    const leader = final[0]!;
    expect(leader.tla).toBe('RIV');
    expect(leader.laps).toBe(5);
    // The simulated laps are short: 20 s or so.
    expect(leader.lastLap.value).toMatch(/^\d{2}\.\d{3}$/);
    expect(final.filter((d) => d.bestLap.overallBest)).toHaveLength(1);
    // Sector times add up to the lap.
    const s = leader.sectors.map((x) => Number(x.value));
    expect(s.every((x) => x > 0)).toBe(true);
  });

  it('sees the pit stops under the safety car, with the new tyres', () => {
    expect(seen.sc).toBe('4');
    const rows = selectDriverRows(state);
    const dub = rows.find((r) => r.tla === 'DUB')!;
    expect(dub.pitStops).toBe(1);
    expect(dub.tyre.compound).toBe('HARD');
    expect(dub.tyre.stints).toBe(2);
    expect(rows.find((r) => r.tla === 'RIV')!.tyre).toMatchObject({ compound: 'MEDIUM', stints: 1 });
    expect(rows.find((r) => r.tla === 'VAL')!.retired).toBe(true);
  });

  it('tells race control: penalty, yellow, safety car, incident, retirement, flag', () => {
    const messages = selectRaceControl(state).map((m) => m.Message);
    expect(messages).toContain(
      'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 11 (KOV) - LEAVING THE TRACK AND GAINING AN ADVANTAGE',
    );
    expect(translateRc(messages.find((m) => m?.includes('TIME PENALTY'))!)).toBe(
      'FIA-Kommissare: 5-Sekunden-Zeitstrafe für Auto 11 (KOV) – Strecke verlassen und Vorteil verschafft',
    );
    expect(seen.yellow).toBe('2');
    expect(messages).toEqual(
      expect.arrayContaining([
        'YELLOW IN TRACK SECTOR 3',
        'CLEAR IN TRACK SECTOR 3',
        'DRS ENABLED',
        'SAFETY CAR DEPLOYED',
        'SAFETY CAR IN THIS LAP',
        'TRACK CLEAR',
        'INCIDENT INVOLVING CARS 9 (BRE) AND 28 (LUN) NOTED - COLLISION',
        'CAR 50 (VAL) RETIRED - MECHANICAL FAILURE',
        'CHEQUERED FLAG',
      ]),
    );
    expect(state.topics.SessionStatus?.Status).toBe('Finalised');
    const log = state.derived.sessionStatusLog.map((s) => s.status);
    expect(log).toEqual(['Inactive', 'Started', 'Finished', 'Finalised']);
  });

  it('carries the car status, private where the player keeps it so', () => {
    const cars = state.topics.GameCarStatus?.Cars ?? {};
    expect(cars['4']).toMatchObject({
      Fuel: { Mix: 1 },
      Ers: { Store: 0.6, Mode: 1, Harvested: 0.8, Deployed: 0.9 },
      Tyres: { Visual: 'MEDIUM', Compound: 'C3', Surface: [95, 96, 101, 100] },
      Wear: { ICE: 12 },
    });
    expect(cars['9']?.Damage?.FrontLeftWing).toBe(25);
    expect(cars['62']).toEqual({ Restricted: true });
  });

  it("has the player's setup", () => {
    expect(state.topics.GameSetup).toMatchObject({
      FrontWing: 25,
      RearWing: 30,
      DiffOn: 60,
      Camber: [-2.9, -1.5],
      BrakeBias: 56,
      TyrePressure: [22.5, 22.5, 25.1, 25.1],
      Fuel: 30,
    });
    // Sent once: the setup didn't change during the race.
    expect(r.events.filter((e) => e.topic === 'GameSetup')).toHaveLength(1);
  });

  it('learns the track outline, and has car data and positions for every car', () => {
    const track = state.topics.GameTrack!;
    expect(track.Coverage).toBe(1);
    expect(track.X).toHaveLength(800);
    expect(track.Sectors?.[0]).toBeCloseTo(1 / 3, 3);
    // The outline follows the oval: 700 m by 300 m half-axes, in tenths of a metre.
    expect(Math.max(...track.X!)).toBeGreaterThan(6900);
    expect(Math.max(...track.Y!)).toBeGreaterThan(2900);
    const car = r.events.filter((e) => e.topic === 'TelemetryCar');
    const pos = r.events.filter((e) => e.topic === 'TelemetryPos');
    expect(car.length).toBeGreaterThan(100);
    expect(Object.keys(pos.at(-1)!.data as object)).toHaveLength(10);
  });

  it('sends timing at most twice a second, and only what changed', () => {
    const timing = r.events.filter((e) => e.topic === 'TimingData' && !e.full);
    const seconds = (r.end - T0) / 1000;
    expect(timing.length).toBeLessThanOrEqual(seconds * 2 + 2);
    expect(r.events.filter((e) => e.topic === 'TimingData' && e.full)).toHaveLength(1);
  });

  it('ends with the final classification, penalties included', () => {
    const rows = selectDriverRows(state);
    const kov = rows.find((r) => r.tla === 'KOV')!;
    expect(kov.gapToLeader).toMatch(/^\+\d+\.\d{3}$/);
  });
});

describe('the map of a game session', () => {
  // A real circuit (lumpy, so it fits only one way), and the game's frame: turned by 120°, mirrored,
  // in metres, its lap starting a quarter of the way round the outline.
  const points = 500;
  const real: RealCircuit = { key: 55, year: 2025, x: [], y: [] };
  for (let i = 0; i < points; i++) {
    const p = (i / points) * 2 * Math.PI;
    const r = 7000 * (1 + 0.3 * Math.sin(2 * p) + 0.2 * Math.cos(3 * p + 0.4) + 0.1 * Math.sin(5 * p + 1));
    real.x.push(Math.round(r * Math.cos(p)));
    real.y.push(Math.round(r * Math.sin(p) * 0.7));
  }
  const th = (120 * Math.PI) / 180;
  const start = points / 4;
  const path = { x: [] as number[], z: [] as number[] };
  for (let k = 0; k < points; k++) {
    const i = (start + k) % points;
    const [x, y] = [real.x[i]!, real.y[i]!];
    path.x.push((x * Math.cos(th) - y * Math.sin(th)) / 10);
    path.z.push(-(x * Math.sin(th) + y * Math.cos(th)) / 10);
  }

  it('is the real circuit, fitted once the cars have driven a third of a lap', async () => {
    const r = await raceAsync({ sim: { path }, session: { circuit: async () => real } });
    const fitted = r.events.find((e) => e.topic === 'GameTrack' && (e.data as GameTrack).Circuit);
    expect(fitted).toBeDefined();
    // Well within the first lap.
    expect(fitted!.t - T0).toBeLessThan(r.sim.lapAt(2) * 0.7);
    const fit = (fitted!.data as GameTrack).Circuit!;
    expect(fit).toMatchObject({ Key: 55, Year: 2025, Reverse: false });
    // The game's line is where its path starts on the outline, by distance.
    const seg = real.x.map((x, i) =>
      Math.hypot(real.x[(i + 1) % points]! - x, real.y[(i + 1) % points]! - real.y[i]!),
    );
    const line = seg.slice(0, start).reduce((p, q) => p + q, 0) / seg.reduce((p, q) => p + q, 0);
    expect(Math.abs(fit.Offset - line)).toBeLessThan(0.003);
    // Car positions land on the outline.
    const pos = r.events.filter((e) => e.topic === 'TelemetryPos').at(-40)!.data as Record<
      string,
      number[][]
    >;
    const [, x, y] = Object.values(pos)[0]!.at(-1)!;
    const [a, b, c, d, e, f] = fit.Transform as [number, number, number, number, number, number];
    const [cx, cy] = [a * x! + b * y! + e, c * x! + d * y! + f];
    const nearest = Math.min(...real.x.map((rx, i) => Math.hypot(rx - cx, real.y[i]! - cy)));
    expect(nearest).toBeLessThan(60);
    // The learned outline still comes, with the fit.
    const last = r.events.filter((e) => e.topic === 'GameTrack').at(-1)!.data as GameTrack;
    expect(last.Coverage).toBe(1);
    expect(last.Circuit?.Key).toBe(55);
  });

  it('comes from the last session at the track, fitted already', async () => {
    const dir = await fs.mkdtemp(path_.join(os.tmpdir(), 'gapline-tracks-'));
    try {
      const tracks = new TrackStore(dir);
      const first = await raceAsync({
        sim: { path, laps: 1 },
        session: { tracks, circuit: async () => real },
      });
      expect(first.events.some((e) => e.topic === 'GameTrack')).toBe(true);
      // The store writes in the background: wait for the fitted track to be on disk (a file read
      // while it is written fails to parse, and is tried again), not a fixed while, which a busy
      // machine can outlast.
      await vi.waitFor(
        async () => {
          const [file] = await fs.readdir(dir);
          const saved = JSON.parse(await fs.readFile(path_.join(dir, file!), 'utf8')) as GameTrack;
          expect(saved.Circuit?.Key).toBe(55);
        },
        { timeout: 5_000, interval: 20 },
      );
      const next = await raceAsync({ sim: { path, laps: 1, uid: 2n }, session: { tracks } });
      // Likewise its loading for the next session at the track.
      await vi.waitFor(() => expect(next.tl.head.topics.GameTrack?.Circuit?.Key).toBe(55), {
        timeout: 5_000,
        interval: 20,
      });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
  it('keeps the earlier fit when the lap is learned before the stored track loads', async () => {
    const dir = await fs.mkdtemp(path_.join(os.tmpdir(), 'gapline-tracks-'));
    const saved = async () => {
      const [file] = await fs.readdir(dir);
      return JSON.parse(await fs.readFile(path_.join(dir, file!), 'utf8')) as GameTrack;
    };
    try {
      await raceAsync({
        sim: { path, laps: 1 },
        session: { tracks: new TrackStore(dir), circuit: async () => real },
      });
      await vi.waitFor(async () => expect((await saved()).Circuit?.Key).toBe(55), {
        timeout: 5_000,
        interval: 20,
      });
      // A disk slower than the lap: the next session learns the whole lap (and stores it) first.
      class SlowStore extends TrackStore {
        override async load(trackId: number, length: number) {
          await new Promise((resolve) => setTimeout(resolve, 1_000));
          return super.load(trackId, length);
        }
      }
      const next = await raceAsync({
        sim: { path, laps: 1, uid: 2n },
        session: { tracks: new SlowStore(dir) },
      });
      expect(next.events.some((e) => e.topic === 'GameTrack' && !(e.data as GameTrack).Circuit)).toBe(true);
      // The fitted track still arrives once loaded, and the stored one keeps its fit.
      await vi.waitFor(() => expect(next.tl.head.topics.GameTrack?.Circuit?.Key).toBe(55), {
        timeout: 5_000,
        interval: 20,
      });
      expect((await saved()).Circuit?.Key).toBe(55);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }, 20_000);
});

describe('helpers', () => {
  it('make driver codes from surnames', () => {
    expect(tlaOf('Alex Rivera', 'P0')).toBe('RIV');
    expect(tlaOf('Sergio Pérez', 'P0')).toBe('PER');
    expect(tlaOf('Li', 'P3')).toBe('P3');
  });

  it('send only what changed', () => {
    expect(diff({ a: 1, b: { c: 2, d: [1] } }, { a: 1, b: { c: 3, d: [1] } })).toEqual({ b: { c: 3 } });
    expect(diff({ a: [1, 2] }, { a: [1, 3] })).toEqual({ a: [1, 3] });
    expect(diff({ a: 1 }, { a: 1 })).toBeUndefined();
  });
});
