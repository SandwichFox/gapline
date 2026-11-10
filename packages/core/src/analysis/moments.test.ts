import { describe, expect, it } from 'vitest';
import { keyMoments, visibleMoments } from './moments';
import { createState, type F1State, type LapRecord } from '../state/state';

const T0 = Date.UTC(2026, 9, 25, 20);
const LAP = 90_000;

/** A race of three cars over six laps, each lap 90 s, set by the places at each line. */
function race(
  places: Record<string, number[]>,
  extra: Partial<F1State['derived']> = {},
  type = 'Race',
): F1State {
  const s = createState();
  const laps: Record<string, LapRecord[]> = {};
  for (const [num, list] of Object.entries(places))
    laps[num] = list.map((position, i) => ({
      lap: i + 1,
      t: T0 + (i + 1) * LAP + Number(num),
      time: LAP - (i + 1) * 100 + Number(num),
      sectors: [],
      position,
    }));
  return {
    ...s,
    topics: {
      ...s.topics,
      SessionInfo: { Key: 1, Name: type, Type: type } as F1State['topics']['SessionInfo'],
      DriverList: {
        '1': { Tla: 'AAA' },
        '2': { Tla: 'BBB' },
        '3': { Tla: 'CCC' },
      } as F1State['topics']['DriverList'],
    },
    derived: { ...s.derived, laps, ...extra },
  };
}

describe('keyMoments', () => {
  it('finds a pass for a place, from the start of the lap it came on', () => {
    const m = keyMoments(race({ '1': [1, 1, 2, 2], '2': [2, 2, 1, 1], '3': [3, 3, 3, 3] }));
    const passes = m.filter((x) => x.kind === 'overtake');
    expect(passes).toEqual([
      {
        kind: 'overtake',
        t: T0 + 2 * LAP + 2,
        knownAt: T0 + 3 * LAP + 2,
        lap: 3,
        cars: ['BBB', 'AAA'],
        data: { place: 1 },
      },
    ]);
  });

  it('names the car now right behind for a pass over two', () => {
    const m = keyMoments(race({ '1': [1, 2], '2': [2, 3], '3': [3, 1] }));
    expect(m.filter((x) => x.kind === 'overtake').map((x) => x.cars)).toEqual([['CCC', 'AAA']]);
  });

  it('counts no place lost in the pits as a pass, and shows the stop instead', () => {
    const m = keyMoments(
      race(
        { '1': [1, 1, 3, 3], '2': [2, 2, 1, 1], '3': [3, 3, 2, 2] },
        { pitStops: { '1': [{ lap: 3, inT: T0 + 3 * LAP - 20_000, stopMs: 2_400 }] } },
      ),
    );
    expect(m.filter((x) => x.kind === 'overtake')).toEqual([]);
    expect(m.find((x) => x.kind === 'pit')).toEqual({
      kind: 'pit',
      t: T0 + 3 * LAP - 28_000,
      knownAt: T0 + 4 * LAP + 1,
      lap: 3,
      cars: ['AAA'],
      data: { stop: '2.4', from: 1, to: 3 },
    });
  });

  it('marks a retirement from the car’s last time over the line', () => {
    const s = race({ '1': [1, 1, 1], '2': [2, 2] });
    s.topics.TimingData = { Lines: { '2': { Retired: true } } } as F1State['topics']['TimingData'];
    expect(keyMoments(s).filter((x) => x.kind === 'retired')).toEqual([
      {
        kind: 'retired',
        t: T0 + 2 * LAP + 2,
        knownAt: T0 + 2 * LAP + 2,
        lap: 3,
        cars: ['BBB'],
        data: { from: 2 },
      },
    ]);
  });

  it('marks each new fastest lap after a race’s opening laps', () => {
    const m = keyMoments(race({ '1': [1, 1, 1, 1, 1, 1], '2': [2, 2, 2, 2, 2, 2] }));
    const fastest = m.filter((x) => x.kind === 'fastest');
    // AAA's every lap is faster than the last; laps 1–3 are left out.
    expect(fastest.map((x) => [x.lap, x.cars[0]])).toEqual([
      [4, 'AAA'],
      [5, 'AAA'],
      [6, 'AAA'],
    ]);
    expect(fastest[0]!.data).toEqual({ time: '1:29.601' });
    // From the start of that lap.
    expect(fastest[0]!.t).toBe(T0 + 4 * LAP + 1 - 89_601);
  });

  it('has no passes or pit stops outside races, and each new fastest lap from the first', () => {
    const m = keyMoments(race({ '1': [1, 2, 2], '2': [2, 1, 1] }, {}, 'Qualifying'));
    expect(m.some((x) => x.kind === 'overtake' || x.kind === 'pit')).toBe(false);
    expect(m.filter((x) => x.kind === 'fastest').map((x) => x.lap)).toEqual([1, 2, 3]);
  });

  it('takes flags, safety cars and penalties given from race control, a chequered flag once an end', () => {
    const s = race({ '1': [1], '2': [2] });
    const msg = (min: number, Message: string, Flag?: string) => ({
      Utc: new Date(T0 + min * 60_000).toISOString(),
      Category: Flag ? 'Flag' : 'Other',
      Message,
      Flag,
      Lap: min,
    });
    s.topics.RaceControlMessages = {
      Messages: [
        msg(10, 'SAFETY CAR DEPLOYED'),
        msg(20, 'VIRTUAL SAFETY CAR DEPLOYED'),
        msg(25, 'RED FLAG', 'RED'),
        msg(30, 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 2 (BBB) - CAUSING A COLLISION'),
        msg(31, 'FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 2 (BBB) - CAUSING A COLLISION'),
        msg(32, 'FIA STEWARDS: DRIVE THROUGH PENALTY FOR CAR 1 (AAA) - SPEEDING IN THE PIT LANE'),
        msg(40, 'CHEQUERED FLAG', 'CHEQUERED'),
        msg(41, 'CHEQUERED FLAG', 'CHEQUERED'),
        msg(60, 'CHEQUERED FLAG', 'CHEQUERED'),
      ],
    } as F1State['topics']['RaceControlMessages'];
    const m = keyMoments(s).filter((x) => x.kind !== 'fastest');
    expect(m.map((x) => [x.kind, x.lap, x.cars, x.data])).toEqual([
      ['sc', 10, [], undefined],
      ['vsc', 20, [], undefined],
      ['red', 25, [], undefined],
      ['penalty', 30, ['BBB'], { penalty: 'time', seconds: 5 }],
      ['penalty', 32, ['AAA'], { penalty: 'driveThrough' }],
      ['chequered', 40, [], undefined],
      ['chequered', 60, [], undefined],
    ]);
    // A little before the message.
    expect(m[0]!.t).toBe(T0 + 10 * 60_000 - 3_000);
  });
});

describe('viewer-visible moments', () => {
  it('does not reveal a pass at its earlier replay jump point', () => {
    const moments = keyMoments(race({ '1': [1, 1, 2], '2': [2, 2, 1] }));
    const pass = moments.find((m) => m.kind === 'overtake')!;
    expect(visibleMoments(moments, pass.t)).not.toContain(pass);
    expect(visibleMoments(moments, pass.knownAt!)).toContain(pass);
    expect(visibleMoments(moments, pass.knownAt! + 60001, 60000)).not.toContain(pass);
  });
  it('waits until the out-lap position is known before revealing full stop details', () => {
    const s = race(
      { '1': [1, 1, 2, 2] },
      { pitStops: { '1': [{ lap: 3, inT: T0 + 250000, outT: T0 + 270000 }] } },
    );
    const pit = keyMoments(s).find((m) => m.kind === 'pit')!;
    expect(visibleMoments([pit], T0 + 280000)).toEqual([]);
    expect(visibleMoments([pit], T0 + 360001)).toEqual([pit]);
  });
  it('uses the actual retirement report, not the last completed lap', () => {
    const s = race({ '1': [1, 1] }, { retiredAt: { '1': T0 + 240000 } });
    s.topics.TimingData = { Lines: { '1': { Retired: true } } } as F1State['topics']['TimingData'];
    const moments = keyMoments(s);
    expect(visibleMoments(moments, T0 + 200000)).toEqual([]);
    expect(visibleMoments(moments, T0 + 240000)[0]?.kind).toBe('retired');
  });
  it('hides older markers with no known-at timestamp', () => {
    expect(visibleMoments([{ kind: 'red', t: 100, cars: [] }], 200)).toEqual([]);
  });
});
