import { describe, expect, it } from 'vitest';
import { applyEvents, createState } from '../state/state';
import type { FeedEvent } from '../state/types';
import type { DriverRow } from '../state/selectors';
import {
  classifyWithPenalties,
  parsePenalty,
  penaltyLabel,
  pendingTimePenaltyMs,
  penaltyPassMs,
  selectPenalties,
  type PendingPenalty,
} from './penalties';
import { optimalStop } from './pitwindow';
import { stopCosts } from './stopcosts';
import { lapTimes, simulateExchange, type CarModel } from './undercut';

const rc = (t: number, Message: string): FeedEvent => ({
  t,
  topic: 'RaceControlMessages',
  data: { Messages: { [String(t)]: { Utc: new Date(t).toISOString(), Category: 'Other', Message } } },
});

describe('penalties', () => {
  const time = (num: string, seconds: number): PendingPenalty => ({
    kind: 'time',
    seconds,
    num,
    served: false,
  });

  it('labels the open penalties as the tower shows them', () => {
    expect(penaltyLabel(undefined)).toBeUndefined();
    expect(penaltyLabel([time('9', 5), time('9', 5)])).toBe('+10s');
    expect(penaltyLabel([{ kind: 'driveThrough', num: '9', served: false }, time('9', 5)])).toBe('+5s DT');
    expect(penaltyLabel([{ kind: 'stopGo', seconds: 10, num: '9', served: false }])).toBe('SG10');
  });

  it('classifies a race with the time penalties still open added to the gaps', () => {
    const row = (num: string, position: number, gapToLeader?: string, extra: Partial<DriverRow> = {}) =>
      ({ num, tla: num, position, gapToLeader, retired: false, ...extra }) as DriverRow;
    const rows = [
      row('1', 1, 'LAP 20'),
      row('2', 2, '+3.344'),
      row('3', 3, '+4.448'),
      row('4', 4, '+6.338'),
      row('5', 5, '1L'),
      row('6', 6, undefined, { retired: true }),
    ];
    const order = (penalties: Record<string, PendingPenalty[]>) =>
      classifyWithPenalties(rows, penalties).map((c) => c.row.num);
    expect(order({})).toEqual(['1', '2', '3', '4', '5', '6']);
    // Five seconds drop P3 behind P4.
    const third = classifyWithPenalties(rows, { '3': [time('3', 5)] });
    expect(third.map((c) => c.row.num)).toEqual(['1', '2', '4', '3', '5', '6']);
    expect(third[3]).toMatchObject({ penaltyMs: 5000, gap: { ms: 9448 } });
    // The leader's penalty hands the win to P2; gaps are to the new winner, laps down stay behind.
    const leader = classifyWithPenalties(rows, { '1': [time('1', 5)] });
    expect(leader.map((c) => c.row.num)).toEqual(['2', '3', '1', '4', '5', '6']);
    expect(leader.map((c) => c.gap)).toEqual([
      { ms: 0 },
      { ms: 1104 },
      { ms: 1656 },
      { ms: 2994 },
      { laps: 1 },
      undefined,
    ]);
  });

  it('parses the stewards messages seen in the feed', () => {
    expect(
      parsePenalty(
        'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:04:59)',
      ),
    ).toEqual({
      kind: 'time',
      seconds: 5,
      num: '63',
      reason: 'LEAVING THE TRACK AND GAINING AN ADVANTAGE',
      served: false,
    });
    expect(
      parsePenalty(
        'FIA STEWARDS: PENALTY SERVED - 10 SECOND TIME PENALTY FOR CAR 87 (BEA) - CAUSING A COLLISION',
      ),
    ).toMatchObject({ kind: 'time', seconds: 10, num: '87', reason: 'CAUSING A COLLISION', served: true });
    expect(
      parsePenalty('FIA STEWARDS: DRIVE THROUGH PENALTY FOR CAR 10 (GAS) - PIT LANE SPEEDING'),
    ).toMatchObject({ kind: 'driveThrough', num: '10', served: false });
    expect(
      parsePenalty('FIA STEWARDS: 10 SECOND STOP/GO PENALTY FOR CAR 18 (STR) - UNSAFE RELEASE'),
    ).toMatchObject({
      kind: 'stopGo',
      seconds: 10,
      num: '18',
    });
    for (const other of [
      'FIA STEWARDS: TURN 1 INCIDENT INVOLVING CARS 43 (COL) AND 41 (LIN) NOTED',
      'FIA STEWARDS: TURN 4 INCIDENT INVOLVING CAR 63 (RUS) UNDER INVESTIGATION - LEAVING THE TRACK',
      'FIA STEWARDS: TURN 4 INCIDENT INVOLVING CAR 63 (RUS) REVIEWED NO FURTHER INVESTIGATION',
      'CAR 63 (RUS) TIME 1:41.346 DELETED - TRACK LIMITS AT TURN 12 LAP 26 15:47:25',
      undefined,
    ])
      expect(parsePenalty(other)).toBeUndefined();
  });

  it('keeps penalties open until they are served', () => {
    const issued = [
      rc(
        1000,
        'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE',
      ),
      rc(2000, 'FIA STEWARDS: 10 SECOND TIME PENALTY FOR CAR 87 (BEA) - CAUSING A COLLISION'),
      rc(3000, 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - CAUSING A COLLISION'),
    ];
    let state = applyEvents(createState(), issued);
    let open = selectPenalties(state);
    expect(open['63']!.map((p) => p.reason)).toEqual([
      'LEAVING THE TRACK AND GAINING AN ADVANTAGE',
      'CAUSING A COLLISION',
    ]);
    expect(pendingTimePenaltyMs(open['63'])).toBe(10_000);
    expect(open['87']![0]).toMatchObject({ seconds: 10, t: 2000 });

    state = applyEvents(state, [
      rc(4000, 'FIA STEWARDS: PENALTY SERVED - 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - CAUSING A COLLISION'),
      rc(
        5000,
        'FIA STEWARDS: PENALTY SERVED - 10 SECOND TIME PENALTY FOR CAR 87 (BEA) - CAUSING A COLLISION',
      ),
    ]);
    open = selectPenalties(state);
    expect(open['63']!.map((p) => p.reason)).toEqual(['LEAVING THE TRACK AND GAINING AN ADVANTAGE']);
    expect(open['87']).toBeUndefined();
    expect(pendingTimePenaltyMs(undefined)).toBe(0);
  });

  it('sizes drive-throughs and stop-and-gos from the pit loss', () => {
    expect(penaltyPassMs({ kind: 'driveThrough', num: '1', served: false }, 22_000)).toBe(19_500);
    expect(penaltyPassMs({ kind: 'stopGo', seconds: 10, num: '1', served: false }, 22_000)).toBe(29_500);
    expect(penaltyPassMs({ kind: 'time', seconds: 5, num: '1', served: false }, 22_000)).toBe(5000);
  });
});

const model = (over: Partial<CarModel> = {}): CarModel => ({
  paceMs: 90_000,
  degMs: 100,
  freshGainMs: 1000,
  freshDegMs: 100,
  warmupMs: 0,
  ...over,
});

describe('penalty in the stop simulation', () => {
  it('adds an open time penalty to the stop lap', () => {
    const plain = lapTimes(model(), 1, 4, 20_000);
    const penalised = lapTimes(model({ penaltyMs: 5000 }), 1, 4, 20_000);
    expect(penalised.map((t, i) => t - plain[i]!)).toEqual([0, 5000, 0, 0]);
    const base = { defender: model(), gapMs: 1500, pitLossMs: 20_000, k: 2, kind: 'undercut' as const };
    const free = simulateExchange({ ...base, attacker: model() });
    const pen = simulateExchange({ ...base, attacker: model({ penaltyMs: 5000 }) });
    expect(pen.marginMs).toBe(free.marginMs - 5000);
  });
});

describe('optimalStop', () => {
  it('finds the stop lap where staying out stops paying off', () => {
    // Stopping one lap later changes the race time by d·(k+1) + gain − freshDeg·(L−k−2). With
    // d = freshDeg = 100 ms, gain = 1 s and L = 30 that is 200·k − 1700: negative up to k = 8,
    // positive from k = 9, so the best stop is after 9 laps, 100 ms ahead of its neighbours.
    const w = optimalStop({ car: model(), lapsLeft: 30, pitLossMs: 20_000, toleranceMs: 0 })!;
    expect(w.bestAfter).toBe(9);
    expect(w.totalsMs[8]! - w.totalsMs[9]!).toBe(100);
    expect(w.totalsMs[10]! - w.totalsMs[9]!).toBe(100);
    expect([w.fromAfter, w.toAfter]).toEqual([9, 9]);
    // Without a stop: 30 laps at 90 s plus 100 ms per lap of age = 2 700 s + 46.5 s.
    expect(w.noStopMs).toBe(2_746_500);
    expect(w.totalsMs[9]).toBe(2_722_500);

    const wide = optimalStop({ car: model(), lapsLeft: 30, pitLossMs: 20_000 })!;
    expect(wide.fromAfter).toBeLessThan(wide.bestAfter);
    expect(wide.toAfter).toBeGreaterThan(wide.bestAfter);
    for (let k = wide.fromAfter; k <= wide.toAfter; k++)
      expect(wide.totalsMs[k]).toBeLessThanOrEqual(wide.totalsMs[wide.bestAfter]! + 1000);
    expect(optimalStop({ car: model(), lapsLeft: 1, pitLossMs: 20_000 })).toBeUndefined();
  });

  it('stops later when the current tyres hardly degrade', () => {
    const early = optimalStop({ car: model({ degMs: 200 }), lapsLeft: 30, pitLossMs: 20_000 })!;
    const late = optimalStop({ car: model({ degMs: 20 }), lapsLeft: 30, pitLossMs: 20_000 })!;
    expect(late.bestAfter).toBeGreaterThan(early.bestAfter);
  });
});

describe('stopCosts', () => {
  // Gaps to the leader (ms). Lap 90 s.
  const cars = [
    { num: '1', gapMs: 0 },
    { num: '2', gapMs: 4000 },
    { num: '3', gapMs: 9000 },
    { num: '4', gapMs: 16_000 },
    { num: '5', gapMs: 30_000 },
    { num: '6', gapMs: 31_000, inPit: true },
  ];

  it('counts the places a stop under VSC saves', () => {
    const costs = stopCosts({ cars, lapMs: 90_000, nowLossMs: 15_000, greenLossMs: 22_000 });
    const leader = costs.find((c) => c.num === '1')!;
    // Green: rejoins at +22 s, behind 2, 3 and 4 → P4. VSC: +15 s, behind 2 and 3 → P3.
    expect(leader).toMatchObject({
      position: 1,
      greenPosition: 4,
      nowPosition: 3,
      placesSaved: 1,
      savingMs: 7000,
    });
    expect(costs.some((c) => c.num === '6')).toBe(false);
    expect(costs[0]!.placesSaved).toBeGreaterThanOrEqual(costs[costs.length - 1]!.placesSaved);
  });

  it('adds car-specific time such as a penalty', () => {
    const costs = stopCosts({
      cars,
      lapMs: 90_000,
      nowLossMs: 15_000,
      greenLossMs: 22_000,
      extraMs: (num) => (num === '1' ? 5000 : 0),
    });
    expect(costs.find((c) => c.num === '1')).toMatchObject({ nowLossMs: 20_000, nowPosition: 4 });
  });
});
