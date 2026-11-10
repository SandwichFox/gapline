import { describe, expect, it } from 'vitest';
import type { ScheduleRound } from '../protocol/api';
import { pointsLeft, titleFight, type TitleEntry } from './title';

const e = (code: string, points: number, wins = 0): TitleEntry => ({ name: code, code, points, wins });

describe('the title fight', () => {
  it('knows when it is decided: nobody can catch the leader with the points left', () => {
    // After round 19 of 2026, four Grands Prix to go: 100 points.
    const f = titleFight([e('RUS', 242, 3), e('ANT', 365, 9), e('HAM', 241, 1)], { races: 4, sprints: 0 });
    expect(f.available).toBe(100);
    expect(f.champion?.code).toBe('ANT');
    expect(f.next).toBeUndefined();
  });

  it('counts those who can still win, one who can only draw level too', () => {
    const f = titleFight([e('ANT', 100), e('RUS', 70), e('HAM', 50), e('VER', 49)], { races: 2, sprints: 0 });
    expect(f.champion).toBeUndefined();
    // HAM can reach 100 and win on countback; VER can't.
    expect(f.contenders.map((c) => [c.code, c.max, c.behind])).toEqual([
      ['ANT', 150, 0],
      ['RUS', 120, 30],
      ['HAM', 100, 50],
    ]);
    // Sprints count, at eight points.
    expect(titleFight([e('A', 100), e('B', 70)], { races: 1, sprints: 1 }).available).toBe(33);
  });

  it('says where the rivals must finish for the leader to clinch it at the next race', () => {
    // 30 ahead with two races left: clinching needs 26 more than the rival's points after the next.
    const f = titleFight([e('ANT', 100), e('RUS', 70)], { races: 2, sprints: 0 });
    expect(f.next?.cases.slice(0, 4)).toEqual([
      { place: 1, rivals: [{ code: 'RUS', worst: 1 }] },
      { place: 2, rivals: [{ code: 'RUS', worst: 2 }] },
      { place: 3, rivals: [{ code: 'RUS', worst: 2 }] },
      { place: 4, rivals: [{ code: 'RUS', worst: 3 }] },
    ]);
    // Out of the points himself, RUS must be eighth or lower.
    expect(f.next?.cases.at(-1)).toEqual({ place: 11, rivals: [{ code: 'RUS', worst: 8 }] });
    // Too far back to clinch next time: no cases.
    expect(titleFight([e('ANT', 100), e('RUS', 90)], { races: 3, sprints: 0 }).next).toBeUndefined();
  });

  it('counts the races and sprints after the standings’ round', () => {
    const round = (n: number, sprint = false): ScheduleRound => ({
      round: n,
      name: `R${n}`,
      circuit: '',
      locality: '',
      country: '',
      sessions: [
        ...(sprint ? [{ name: 'Sprint', kind: 'sprint' as const, start: '' }] : []),
        { name: 'Race', kind: 'race' as const, start: '' },
      ],
    });
    expect(pointsLeft([round(19), round(20, true), round(21), round(22)], 19)).toEqual({
      races: 3,
      sprints: 1,
    });
  });
});
