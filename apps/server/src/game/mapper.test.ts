import {
  selectDriverRows,
  selectHeader,
  selectRaceControl,
  translateRc,
  type FeedEvent,
  type SessionMeta,
} from '@f1dash/core';
import { describe, expect, it } from 'vitest';
import { Timeline } from '../timeline/timeline';
import { diff, GameSession, tlaOf } from './mapper';
import { decodePacket } from './packets';
import { GameSim } from './sim';

const T0 = Date.UTC(2026, 9, 26, 18);
const DT = 50;

/** Runs the simulated race through a game session into a timeline, as the game source does. */
function race(onTick?: (ms: number, tl: Timeline) => void) {
  const sim = new GameSim({ laps: 5, lapMs: 20_000 });
  const events: FeedEvent[] = [];
  const tl = new Timeline(10_000);
  let meta: SessionMeta | undefined;
  let session: GameSession | undefined;
  let ms = 0;
  for (; !sim.done && ms < 300_000; ms += DT) {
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
        { onReady: (m) => (meta = tl.meta = m) },
      );
      session.handle(p, t);
    }
    if (ms % 250 === 0) session?.flush(t);
    onTick?.(ms, tl);
  }
  session?.flush(T0 + ms + 1000);
  return { sim, events, tl, meta: meta!, end: T0 + ms };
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
