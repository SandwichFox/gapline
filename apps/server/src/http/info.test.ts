import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import type { JolpicaRace } from '../sources/jolpica';
import { isAdmin } from './admin';
import { scheduleRound } from '../sources/schedule';

describe('scheduleRound', () => {
  it('lists sprint weekend sessions in time order', () => {
    const race = {
      season: '2026',
      round: '4',
      raceName: 'Miami Grand Prix',
      date: '2026-05-03',
      time: '20:00:00Z',
      Circuit: {
        circuitId: 'miami',
        circuitName: 'Miami International Autodrome',
        Location: { lat: '0', long: '0', locality: 'Miami', country: 'USA' },
      },
      FirstPractice: { date: '2026-05-01', time: '16:00:00Z' },
      SprintQualifying: { date: '2026-05-01', time: '20:30:00Z' },
      Sprint: { date: '2026-05-02', time: '16:00:00Z' },
      Qualifying: { date: '2026-05-02', time: '20:00:00Z' },
    } as JolpicaRace;
    expect(scheduleRound(race).sessions.map((s) => [s.name, s.kind])).toEqual([
      ['Practice 1', 'practice'],
      ['Sprint Qualifying', 'sprint-qualifying'],
      ['Sprint', 'sprint'],
      ['Qualifying', 'qualifying'],
      ['Race', 'race'],
    ]);
  });
});

describe('isAdmin', () => {
  const req = (authorization?: string) => ({ headers: { authorization } }) as FastifyRequest;
  it('requires the exact bearer token and a configured admin token', () => {
    expect(isAdmin(req('Bearer s3cret'), 's3cret')).toBe(true);
    expect(isAdmin(req('Bearer s3cre'), 's3cret')).toBe(false);
    expect(isAdmin(req(undefined), 's3cret')).toBe(false);
    expect(isAdmin(req('Bearer anything'), undefined)).toBe(false);
  });
});
