import { describe, expect, it } from 'vitest';
import { summarizeGameSession, tracksOf, type GameSessionSummary } from './gameprogress';
import type { SessionMeta } from '../state/session';
import type { F1State, LapRecord } from '../state/state';
import type { GameSetup } from '../state/types';

const meta = (over: Partial<SessionMeta> = {}): SessionMeta => ({
  id: 'game-0123456789abcdef',
  year: 2026,
  meetingName: 'Dutch Grand Prix',
  circuitName: 'Zandvoort',
  sessionName: 'Qualifying',
  kind: 'qualifying',
  start: '2026-11-01T18:00:00.000Z',
  ...over,
});

const lap = (n: number, time: number | undefined, over: Partial<LapRecord> = {}): LapRecord => ({
  lap: n,
  t: n * 90_000,
  time,
  sectors: time === undefined ? [] : [time * 0.3, time * 0.4, time * 0.3],
  ...over,
});

const state = (laps: LapRecord[], player = '44'): F1State =>
  ({
    topics: {
      SessionInfo: { Game: { Title: 'F1 25', TrackId: 13 } },
      DriverList: { '1': { Tla: 'VER' }, [player]: { Tla: 'RIV', IsPlayer: true } },
    },
    derived: { laps: { '1': [lap(1, 80_000)], [player]: laps } },
  }) as unknown as F1State;

describe('summarizeGameSession', () => {
  it('carries the setup the session was driven with', () => {
    const setup = { FrontWing: 25, RearWing: 30 } as GameSetup;
    const withSetup = state([lap(1, 90_000)]);
    withSetup.topics.GameSetup = setup;
    expect(summarizeGameSession(meta(), withSetup)?.setup).toEqual(setup);
    expect(summarizeGameSession(meta(), state([lap(1, 90_000)]))?.setup).toBeUndefined();
  });

  it('summarises the player’s clean laps', () => {
    const s = summarizeGameSession(
      meta(),
      state([
        lap(1, 95_000, { pitOut: true }),
        lap(2, 90_500, { compound: 'SOFT' }),
        lap(3, 89_200, { compound: 'SOFT' }),
        lap(4, 89_900, { compound: 'MEDIUM' }),
        lap(5, 120_000), // a mistake, over 107 % of the best
        lap(6, 91_000, { trackStatus: '4' }), // under the safety car
        lap(7, undefined),
      ]),
    )!;
    expect(s).toMatchObject({
      id: 'game-0123456789abcdef',
      trackId: 13,
      track: 'Dutch Grand Prix',
      circuit: 'Zandvoort',
      kind: 'qualifying',
      laps: 6,
      clean: 3,
      bestMs: 89_200,
      bestLap: 3,
      bestCompound: 'SOFT',
      medianMs: 89_900,
    });
    expect(s.stdevMs).toBeGreaterThan(0);
    // The best sectors of the clean laps, put together: all from the 89.2 s lap here.
    expect(s.idealMs).toBeCloseTo(89_200, 6);
  });

  it('puts the best sector of different laps together', () => {
    const s = summarizeGameSession(
      meta(),
      state([
        lap(1, 90_000, { sectors: [30_000, 30_000, 30_000] }),
        lap(2, 90_500, { sectors: [29_000, 31_500, 30_000] }),
      ]),
    )!;
    expect(s.bestMs).toBe(90_000);
    expect(s.idealMs).toBe(29_000 + 30_000 + 30_000);
    // Two laps are not enough for a spread.
    expect(s.stdevMs).toBeUndefined();
  });

  it('copes with a session without timed laps, and without a player', () => {
    const none = summarizeGameSession(meta(), state([lap(1, undefined)]))!;
    expect(none).toMatchObject({ laps: 0, clean: 0 });
    expect(none.bestMs).toBeUndefined();
    expect(none.idealMs).toBeUndefined();
    const nobody = state([]);
    delete nobody.topics.DriverList!['44']!.IsPlayer;
    expect(summarizeGameSession(meta(), nobody)).toBeUndefined();
  });
});

describe('tracksOf', () => {
  const s = (id: string, start: string, over: Partial<GameSessionSummary>): GameSessionSummary => ({
    id,
    start,
    trackId: 13,
    track: 'Dutch Grand Prix',
    sessionName: 'Race',
    kind: 'race',
    laps: 5,
    clean: 5,
    ...over,
  });

  it('groups sessions by track with the personal best, the track driven last first', () => {
    const tracks = tracksOf([
      s('c', '2026-11-03T10:00:00Z', { trackId: 7, track: 'British Grand Prix', bestMs: 88_000 }),
      s('b', '2026-11-02T10:00:00Z', { bestMs: 90_100 }),
      s('a', '2026-11-01T10:00:00Z', { bestMs: 91_000 }),
      s('d', '2026-11-04T10:00:00Z', { trackId: undefined, track: 'Hanoi' }),
    ]);
    expect(tracks.map((t) => t.name)).toEqual(['Hanoi', 'British Grand Prix', 'Dutch Grand Prix']);
    const dutch = tracks[2]!;
    expect(dutch.sessions.map((x) => x.id)).toEqual(['a', 'b']);
    expect(dutch.best?.id).toBe('b');
    expect(tracks[0]!.best).toBeUndefined();
    expect(tracks[0]!.key).toBe('Hanoi');
  });
});
