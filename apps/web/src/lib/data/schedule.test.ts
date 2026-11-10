import type { ScheduleRound } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { focusRound, lastRace, nextSession, roundStatus, splitDuration } from './schedule';

const round = (n: number, day: string): ScheduleRound => ({
  round: n,
  name: `Round ${n} GP`,
  circuit: 'Circuit',
  locality: 'Town',
  country: 'Country',
  sessions: [
    { name: 'Qualifying', kind: 'qualifying', start: `${day}T14:00:00Z` },
    { name: 'Race', kind: 'race', start: `${day}T18:00:00Z` },
  ],
});

describe('schedule', () => {
  const rounds = [round(1, '2026-03-08'), round(2, '2026-03-15')];
  const at = (iso: string) => Date.parse(iso);

  it('finds the session on now or next', () => {
    expect(nextSession(rounds, at('2026-03-01T00:00:00Z'))?.session.name).toBe('Qualifying');
    // Qualifying counts as on for an hour, the race for two.
    expect(nextSession(rounds, at('2026-03-08T14:59:00Z'))?.session.name).toBe('Qualifying');
    expect(nextSession(rounds, at('2026-03-08T19:59:00Z'))).toMatchObject({
      round: { round: 1 },
      session: { name: 'Race' },
    });
    expect(nextSession(rounds, at('2026-03-08T20:01:00Z'))?.round.round).toBe(2);
    expect(nextSession(rounds, at('2026-12-01T00:00:00Z'))).toBeUndefined();
  });

  it('finds the last race once its result can be in', () => {
    expect(lastRace(rounds, at('2026-03-08T20:30:00Z'))).toBeUndefined();
    expect(lastRace(rounds, at('2026-03-08T21:30:00Z'))?.round).toBe(1);
    expect(lastRace(rounds, at('2026-12-01T00:00:00Z'))?.round).toBe(2);
  });

  it('splits a time span, never below zero', () => {
    expect(splitDuration(((2 * 24 + 3) * 60 + 4) * 60_000 + 5_500)).toEqual({ d: 2, h: 3, m: 4, s: 5 });
    expect(splitDuration(-1000)).toEqual({ d: 0, h: 0, m: 0, s: 0 });
  });
});

describe('where each weekend stands', () => {
  const rounds = [round(1, '2026-03-08'), round(2, '2026-03-15'), round(3, '2026-03-22')];
  const at = (iso: string) => Date.parse(iso);
  const statuses = (now: number) => rounds.map((r) => roundStatus(rounds, r, now));

  it('marks the weekends done, under way, next and further off', () => {
    expect(statuses(at('2026-03-01T00:00:00Z'))).toEqual(['next', 'upcoming', 'upcoming']);
    expect(statuses(at('2026-03-08T15:00:00Z'))).toEqual(['live', 'upcoming', 'upcoming']);
    // Three hours after the race starts, its weekend is done.
    expect(statuses(at('2026-03-08T21:01:00Z'))).toEqual(['done', 'next', 'upcoming']);
  });

  it('opens on the weekend under way or next, and on the last once the season is over', () => {
    expect(focusRound(rounds, at('2026-03-10T00:00:00Z'))?.round).toBe(2);
    expect(focusRound(rounds, at('2026-12-01T00:00:00Z'))?.round).toBe(3);
    expect(focusRound([], at('2026-12-01T00:00:00Z'))).toBeUndefined();
  });
});
