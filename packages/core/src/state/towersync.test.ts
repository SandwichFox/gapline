import { describe, expect, it } from 'vitest';
import { applyEvents, createState } from './state';
import { buildTowerLog, findStreamDelay, scoreReading, towerAt, type TowerReading } from './towersync';
import type { FeedEvent } from './types';

const T0 = Date.UTC(2026, 9, 25, 20, 0, 0);
const NUMS = ['1', '81', '4', '16', '44', '63', '12', '14', '10', '55'];

/** Deterministic noise, so the tests don't depend on chance. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

const fmt = (ms: number) => `+${(ms / 1000).toFixed(3)}`;

/**
 * Five minutes of a race: the field spread out behind the leader, each car's gap updated every
 * couple of seconds as it passes a timing point, and two cars swapping places half way.
 */
function race(): FeedEvent[] {
  const rnd = random(7);
  const gaps = NUMS.map((_, i) => i * 2400 + rnd() * 900);
  const order = [...NUMS];
  const lines = () =>
    Object.fromEntries(
      order.map((num, i) => {
        const gap = gaps[NUMS.indexOf(num)]!;
        const ahead = i === 0 ? 0 : gaps[NUMS.indexOf(order[i - 1]!)]!;
        return [
          num,
          {
            Position: String(i + 1),
            GapToLeader: i === 0 ? 'LAP 30' : fmt(gap),
            IntervalToPositionAhead: { Value: i === 0 ? 'LAP 30' : fmt(gap - ahead) },
          },
        ];
      }),
    );
  const events: FeedEvent[] = [{ t: T0, topic: 'TimingData', data: { Lines: lines() }, full: true }];
  for (let t = 1000; t <= 300_000; t += 250) {
    const i = 1 + Math.floor(rnd() * (NUMS.length - 1));
    gaps[i] = Math.max(gaps[i - 1]! + 200, gaps[i]! + (rnd() - 0.45) * 400);
    if (t === 150_000) [order[4], order[5]] = [order[5]!, order[4]!];
    events.push({ t: T0 + t, topic: 'TimingData', data: { Lines: lines() } });
  }
  return events;
}

const events = race();
/** The log of a stretch, as the server makes it: from the state at its start. */
const logOf = (from: number, to: number) =>
  buildTowerLog(
    applyEvents(
      createState(),
      events.filter((e) => e.t <= from),
    ),
    events,
    from,
    to,
  );
const log = logOf(T0, T0 + 300_000);

/** What the TV shows `delayMs` behind the live edge at `at`: tenths, cut off, as broadcasters do. */
function picture(at: number, delayMs: number, mode: 'gap' | 'int' = 'int'): TowerReading {
  const rows = towerAt(log, at - delayMs).map((r) => {
    const v = mode === 'gap' ? r.gap : r.int;
    return { num: r.num, ...(r.pos > 1 && v !== null ? { ms: Math.floor(v / 100) * 100 } : {}) };
  });
  return { at, rows };
}

describe('buildTowerLog', () => {
  it('keeps each change of position, gap and interval once', () => {
    const d = log.drivers['63']!;
    expect(d.pos[0]).toEqual([T0, 6]);
    expect(d.pos.map(([, v]) => v)).toEqual([6, 5]);
    expect(log.drivers['1']!.gap).toEqual([[T0, 0]]);
    expect(d.gap.length).toBeGreaterThan(10);
  });

  it('skips events before and after the stretch', () => {
    const part = logOf(T0 + 100_000, T0 + 120_000);
    const times = Object.values(part.drivers).flatMap((d) => d.gap.map(([t]) => t));
    expect(Math.min(...times)).toBeGreaterThanOrEqual(T0 + 100_000);
    expect(Math.max(...times)).toBeLessThanOrEqual(T0 + 120_000);
  });
});

describe('towerAt', () => {
  it('orders the drivers by position at that moment', () => {
    expect(towerAt(log, T0 + 100_000).map((r) => r.num)).toEqual(NUMS);
    expect(
      towerAt(log, T0 + 200_000)
        .map((r) => r.num)
        .slice(4, 6),
    ).toEqual(['63', '44']);
  });
});

describe('scoreReading', () => {
  it('scores a picture best at the moment it shows', () => {
    const r = picture(T0 + 200_000, 40_000);
    const right = scoreReading(log, r, T0 + 160_000);
    const wrong = scoreReading(log, r, T0 + 130_000);
    expect(right.score).toBe(right.max);
    expect(wrong.score).toBeLessThan(right.score);
  });
});

describe('findStreamDelay', () => {
  it('finds the delay from a few pictures', () => {
    const delay = 42_300;
    const readings = [250_000, 252_000, 254_000, 256_000].map((s) => picture(T0 + s, delay));
    const found = findStreamDelay(log, readings)!;
    expect(found.sure).toBe(true);
    expect(Math.abs(found.delayMs - delay)).toBeLessThanOrEqual(500);
    expect(found.fit).toBeGreaterThan(0.9);
  });

  it('copes with gaps to the leader, missed rows and misread times', () => {
    const delay = 61_000;
    const readings = [260_000, 263_000, 266_000].map((s, i) => {
      const r = picture(T0 + s, delay, 'gap');
      const rows = r.rows.filter((_, j) => (j + i) % 4 !== 0);
      rows[1] = { ...rows[1]!, ms: 99_900 };
      return { ...r, rows };
    });
    const found = findStreamDelay(log, readings)!;
    expect(found.sure).toBe(true);
    expect(Math.abs(found.delayMs - delay)).toBeLessThanOrEqual(500);
  });

  it('gives no answer from too little', () => {
    const r = picture(T0 + 250_000, 30_000);
    expect(findStreamDelay(log, [{ ...r, rows: r.rows.slice(0, 2) }])).toBeUndefined();
  });

  it('is not sure when the pictures fit many delays', () => {
    // Only the order read, which hardly changes.
    const readings = [250_000, 252_000].map((s) => {
      const r = picture(T0 + s, 30_000);
      return { ...r, rows: r.rows.map(({ num }) => ({ num })) };
    });
    expect(findStreamDelay(log, readings)?.sure).toBe(false);
  });

  it('is not sure when the delay is longer than it searches', () => {
    const readings = [250_000, 252_000, 254_000].map((s) => picture(T0 + s, 100_000));
    expect(findStreamDelay(log, readings, { maxDelayMs: 60_000 })?.sure).toBe(false);
  });

  it('only checks pictures against moments the log covers', () => {
    const readings = [picture(T0 + 250_000, 20_000)];
    const part = logOf(T0 + 260_000, T0 + 300_000);
    expect(findStreamDelay(part, readings)).toBeUndefined();
  });
});
