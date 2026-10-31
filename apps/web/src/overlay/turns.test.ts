import { describe, expect, it } from 'vitest';
import { DWELL_MS, nextTurn, spotParts, URGENCY } from './turns';

const { background: B, normal: N, active: A, event: E, final: F } = URGENCY;
const ROTATE = 15_000;

describe('which widget on a spot shows', () => {
  it('taking turns: each with something to show, in order, passing over the empty ones', () => {
    const turns = (u: number[], current: number, shown: number) => nextTurn(u, current, shown, ROTATE, 0);
    expect(turns([1, 1, 1], 0, 5_000)).toBe(0);
    expect(turns([1, 1, 1], 0, ROTATE)).toBe(1);
    expect(turns([1, 0, 1], 0, ROTATE)).toBe(2);
    expect(turns([1, 1, 1], 2, ROTATE)).toBe(0);
    // The one showing runs out: the next at once.
    expect(turns([0, 1, 1], 0, 1_000)).toBe(1);
    expect(turns([0, 0, 0], 1, ROTATE)).toBe(1);
  });

  it('automatically: an event takes over at once', () => {
    // The battle showing, a pit stop comes.
    expect(nextTurn([A, E], 0, 1_000, ROTATE)).toBe(1);
    // The background showing, a close fight starts: at once too.
    expect(nextTurn([B, A], 0, 1_000, ROTATE)).toBe(1);
    // A little more urgent (a message fading in): once the one showing has had its moment.
    expect(nextTurn([B, N], 0, 1_000, ROTATE)).toBe(0);
    expect(nextTurn([B, N], 0, DWELL_MS, ROTATE)).toBe(1);
    // The result beats everything.
    expect(nextTurn([E, F, A], 0, 1_000, ROTATE)).toBe(0);
    expect(nextTurn([E, F, A], 0, DWELL_MS, ROTATE)).toBe(1);
  });

  it('automatically: the one showing stays while it matters most, and gives way when it runs out', () => {
    expect(nextTurn([E, B, B], 0, 60_000, ROTATE)).toBe(0);
    expect(nextTurn([0, B, A], 0, 500, ROTATE)).toBe(2);
    // As urgent as each other: they take turns.
    expect(nextTurn([B, A, B, B], 0, ROTATE, ROTATE)).toBe(1);
    expect(nextTurn([A, B, A, B], 0, 1_000, ROTATE)).toBe(0);
    expect(nextTurn([A, B, A, B], 0, ROTATE, ROTATE)).toBe(2);
    expect(nextTurn([B, 0, B], 0, ROTATE, ROTATE)).toBe(2);
    expect(nextTurn([B, 0, B], 0, ROTATE - 1, ROTATE)).toBe(0);
  });

  it('keeps the session bar, the messages and the pit stops beside the one showing', () => {
    expect(spotParts(['session', 'messages', 'battle'])).toEqual(['session', 'messages', 'battle']);
    expect(spotParts(['session', 'messages', 'battle', 'strategy'])).toEqual([
      'session',
      'messages',
      ['battle', 'strategy'],
    ]);
    expect(spotParts(['leaderboard', 'session', 'map', 'pits'])).toEqual([
      ['leaderboard', 'map'],
      'session',
      'pits',
    ]);
    expect(spotParts(['results', 'grid'])).toEqual([['results', 'grid']]);
  });
});
