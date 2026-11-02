import { expect, it } from 'vitest';
import { progressEntry, resumeTime } from './replay-progress';

it('resumes saved progress but honors explicit shared times, laps and restarts', () => {
  const saved = progressEntry(50000, 1000, 100000, 'Race')!;
  expect(resumeTime(new URLSearchParams(), saved)).toBe(50000);
  expect(resumeTime(new URLSearchParams('t=20000'), saved)).toBe(20000);
  expect(resumeTime(new URLSearchParams('lap=4'), saved)).toBeUndefined();
  expect(resumeTime(new URLSearchParams('restart=1'), saved)).toBeUndefined();
  expect(resumeTime(new URLSearchParams(), { ...saved, complete: true })).toBeUndefined();
});
it('bounds progress and rejects invalid clocks', () => {
  expect(progressEntry(NaN, 1, 100, 'Race')).toBeUndefined();
  expect(progressEntry(1, 2, 100, 'Race')).toBeUndefined();
  expect(progressEntry(101000, 1000, 100000, 'Race')).toMatchObject({ t: 100000, complete: true });
  expect(progressEntry(50000, 1000, 100000, 'Race')?.complete).toBe(false);
});
