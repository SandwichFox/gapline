import { describe, expect, it } from 'vitest';
import type { Moment } from './moments';
import { chapters, excitement, sessionPreview, visibleChapters } from './replayguide';
import { createState, type F1State, type LapRecord } from '../state/state';

const T0 = Date.UTC(2026, 9, 25, 20);
const LAP = 90_000;

/** A race of three cars, each lap 90 s, set by the places and intervals at each line. */
function race(
  places: Record<string, number[]>,
  opts: { intervals?: Record<string, (string | undefined)[]>; type?: string; total?: number } = {},
): F1State {
  const s = createState();
  const laps: Record<string, LapRecord[]> = {};
  for (const [num, list] of Object.entries(places))
    laps[num] = list.map((position, i) => ({
      lap: i + 1,
      t: T0 + (i + 1) * LAP,
      time: LAP,
      sectors: [],
      position,
      interval: opts.intervals?.[num]?.[i],
    }));
  const type = opts.type ?? 'Race';
  return {
    ...s,
    t: T0 + (Object.values(places)[0]!.length + 1) * LAP,
    topics: {
      ...s.topics,
      SessionInfo: { Key: 1, Name: type, Type: type } as F1State['topics']['SessionInfo'],
      DriverList: {
        '1': { Tla: 'AAA', FullName: 'Ann AAA', TeamName: 'Red', TeamColour: 'FF0000' },
        '2': { Tla: 'BBB', FullName: 'Bob BBB', TeamName: 'Blue', TeamColour: '0000FF' },
        '3': { Tla: 'CCC', FullName: 'Cid CCC', TeamName: 'Green', TeamColour: '00FF00' },
      } as F1State['topics']['DriverList'],
      ...(opts.total ? { LapCount: { TotalLaps: opts.total } } : {}),
    },
    derived: { ...s.derived, laps },
  };
}

const lapStarts = (n: number) => Array.from({ length: n }, (_, i) => ({ lap: i + 1, t: T0 + i * LAP }));

const moment = (kind: Moment['kind'], lap: number, extra: Partial<Moment> = {}): Moment => ({
  kind,
  t: T0 + (lap - 1) * LAP,
  knownAt: T0 + lap * LAP,
  lap,
  cars: [],
  ...extra,
});

describe('excitement', () => {
  it('scores each lap of a race by what happened on it, the busiest lap 1', () => {
    const s = race({ '1': [1, 1, 1, 1], '2': [2, 2, 2, 2], '3': [3, 3, 3, 3] });
    const bins = excitement(
      s,
      [moment('overtake', 3), moment('overtake', 3), moment('sc', 3), moment('overtake', 3)],
      lapStarts(4),
      { start: T0, end: T0 + 4 * LAP },
    );
    expect(bins.map((b) => b.lap)).toEqual([1, 2, 3, 4]);
    expect(bins[2]!.score).toBe(1);
    expect(bins[1]!.score).toBe(0);
    // The start counts too, but less than three passes and a safety car.
    expect(bins[0]!.score).toBeGreaterThan(0);
    expect(bins[0]!.score).toBeLessThan(1);
    // Not shown before the lap is over.
    expect(bins[2]!.knownAt).toBe(T0 + 3 * LAP);
  });

  it('keeps a quiet race looking quiet', () => {
    const s = race({ '1': [1, 1, 1], '2': [2, 2, 2] });
    const bins = excitement(s, [moment('pit', 2)], lapStarts(3), { start: T0, end: T0 + 3 * LAP });
    expect(Math.max(...bins.map((b) => b.score))).toBeLessThan(1);
  });

  it('counts cars within a second of each other as a fight', () => {
    const s = race({ '1': [1, 1, 1], '2': [2, 2, 2] }, { intervals: { '2': ['+3.0', '+0.4', '+5.0'] } });
    const bins = excitement(s, [], lapStarts(3), { start: T0, end: T0 + 3 * LAP });
    expect(bins[1]!.score).toBeGreaterThan(bins[2]!.score);
  });

  it('splits a session without a race into stretches of time', () => {
    const s = race({ '1': [1, 1] }, { type: 'Practice' });
    s.derived.sessionStatusLog = [{ t: T0, status: 'Started' }];
    const bins = excitement(s, [], [], { start: T0, end: T0 + 60 * 60_000 });
    expect(bins).toHaveLength(60);
    expect(bins[0]!.lap).toBeUndefined();
  });
});

describe('chapters', () => {
  it('marks a race’s start, safety car, pit window, final laps and flag', () => {
    const s = race({ '1': Array(20).fill(1), '2': Array(20).fill(2), '3': Array(20).fill(3) }, { total: 20 });
    const laps = lapStarts(20);
    const list = chapters(
      s,
      [
        moment('pit', 9, { cars: ['AAA'] }),
        moment('pit', 10, { cars: ['BBB'] }),
        moment('pit', 11, { cars: ['CCC'] }),
        moment('chequered', 20, { t: T0 + 20 * LAP }),
      ],
      {
        laps,
        trackStatus: [
          { t: T0 + 4.5 * LAP, status: '4' },
          { t: T0 + 6 * LAP, status: '1' },
        ],
        sessionStatus: [{ t: T0, status: 'Started' }],
      },
    );
    expect(list.map((c) => [c.kind, c.lap])).toEqual([
      ['start', 1],
      ['sc', 5],
      ['pits', 9],
      ['finale', 16],
      ['end', 20],
    ]);
    expect(list.filter((c) => c.spoiler).map((c) => c.kind)).toEqual(['sc', 'pits']);
  });

  it('shows qualifying’s parts', () => {
    const s = race({ '1': [1] }, { type: 'Qualifying' });
    const list = chapters(s, [], {
      laps: [],
      trackStatus: [],
      sessionStatus: [
        { t: T0, status: 'Started' },
        { t: T0 + 1, status: 'Finished' },
        { t: T0 + 2, status: 'Started' },
        { t: T0 + 3, status: 'Finished' },
        { t: T0 + 4, status: 'Started' },
      ],
    });
    expect(list.map((c) => c.part)).toEqual([1, 2, 3]);
  });

  it('counts a virtual safety car once, also while it ends', () => {
    const s = race({ '1': [1] });
    const list = chapters(s, [], {
      laps: [],
      trackStatus: [
        { t: T0 + 1, status: '6' },
        { t: T0 + 2, status: '7' },
        { t: T0 + 3, status: '1' },
      ],
      sessionStatus: [],
    });
    expect(list.map((c) => c.kind)).toEqual(['vsc']);
  });

  it('keeps chapters that tell what will happen hidden until then', () => {
    const list = [
      { kind: 'start' as const, t: 0, spoiler: false },
      { kind: 'sc' as const, t: 50, spoiler: true },
      { kind: 'finale' as const, t: 90, spoiler: false },
    ];
    expect(visibleChapters(list, 10).map((c) => c.kind)).toEqual(['start', 'finale']);
    expect(visibleChapters(list, 60).map((c) => c.kind)).toEqual(['start', 'sc', 'finale']);
  });
});

describe('sessionPreview', () => {
  it('counts what happened, the lead changes, and rates a race', () => {
    const s = race({ '1': [1, 2, 2, 1], '2': [2, 1, 1, 2], '3': [3, 3, 3, 3] });
    const moments = [moment('overtake', 2), moment('overtake', 4), moment('sc', 3), moment('pit', 3)];
    const curve = excitement(s, moments, lapStarts(4), { start: T0, end: T0 + 4 * LAP });
    const p = sessionPreview(s, moments, curve);
    expect(p.kind).toBe('race');
    expect(p.counts).toMatchObject({ overtakes: 2, pits: 1, safetyCars: 1, leadChanges: 2 });
    expect(p.rating).toBeGreaterThan(5);
    expect(p.rating).toBeLessThanOrEqual(10);
    expect(p.curve).toHaveLength(4);
  });

  it('rates a processional race low', () => {
    const places = { '1': Array(30).fill(1), '2': Array(30).fill(2), '3': Array(30).fill(3) };
    const s = race(places);
    const curve = excitement(s, [], lapStarts(30), { start: T0, end: T0 + 30 * LAP });
    expect(sessionPreview(s, [], curve).rating).toBeLessThan(2);
  });

  it('calls a race wet when cars ran on wet tyres', () => {
    const s = race({ '1': [1, 1] });
    s.derived.laps['1']![1]!.compound = 'INTERMEDIATE';
    expect(sessionPreview(s, [], []).weather?.rain).toBe(true);
  });

  it('has no rating outside races', () => {
    const s = race({ '1': [1, 1] }, { type: 'Practice' });
    expect(sessionPreview(s, [], []).rating).toBeUndefined();
  });
});
