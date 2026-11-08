import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { ODriver, OSession } from '../sources/openf1';
import { headshotSessions, registerHeadshots } from './headshots';

const session = (key: number, date: string, name = 'Race', extra: Partial<OSession> = {}): OSession => ({
  session_key: key,
  meeting_key: key,
  session_name: name,
  session_type: name === 'Qualifying' ? 'Qualifying' : 'Race',
  date_start: date,
  date_end: date,
  year: 2026,
  ...extra,
});

const NOW = Date.parse('2026-05-10T00:00:00Z');
const sessions = [
  session(1, '2026-03-08T04:00:00Z'),
  session(2, '2026-03-14T06:00:00Z', 'Sprint'),
  session(3, '2026-03-15T06:00:00Z'),
  session(4, '2026-04-05T05:00:00Z', 'Race', { is_cancelled: true }),
  session(5, '2026-05-09T20:00:00Z', 'Qualifying'),
  session(6, '2026-06-01T13:00:00Z'),
];

const driver = (code: string, url?: string): ODriver => ({
  driver_number: 1,
  name_acronym: code,
  headshot_url: url,
});

describe('headshots', () => {
  it('takes the first and the latest Grand Prix that have started', () => {
    expect(headshotSessions(sessions, NOW)).toEqual([1, 3]);
    expect(headshotSessions(sessions.slice(0, 1), NOW)).toEqual([1]);
    expect(headshotSessions(sessions, Date.parse('2026-01-01'))).toEqual([]);
  });

  it('maps codes to pictures, the latest race winning', async () => {
    const app = Fastify();
    registerHeadshots(app, {
      openf1: {
        sessions: async () => sessions,
        drivers: async (key: number) =>
          key === 1 ? [driver('AAA', 'old-a'), driver('BBB', 'b')] : [driver('AAA', 'new-a'), driver('CCC')],
      },
      now: () => NOW,
    });
    const res = await app.inject('/api/headshots/2026');
    expect(res.json()).toEqual({ AAA: 'new-a', BBB: 'b' });
    expect((await app.inject('/api/headshots/2010')).json()).toEqual({});
    expect((await app.inject('/api/headshots/abc')).statusCode).toBe(400);
  });

  it('answers with none when OpenF1 is out of reach', async () => {
    const app = Fastify();
    registerHeadshots(app, {
      openf1: {
        sessions: async () => {
          throw new Error('offline');
        },
        drivers: async () => [],
      },
    });
    const res = await app.inject('/api/headshots/2026');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({});
  });
});
