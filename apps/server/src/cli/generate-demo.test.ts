import { applyEvents, createState, selectDriverRows, type FeedEvent, type TimingData } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { generateDemo } from './generate-demo';

const isCrossing = (ev: FeedEvent) =>
  ev.topic === 'TimingData' &&
  !ev.full &&
  Object.values((ev.data as TimingData).Lines ?? {}).some((l) => l?.NumberOfLaps !== undefined);

describe('generateDemo', () => {
  it('keeps every position in the race taken exactly once', () => {
    const { events } = generateDemo();
    let state = createState();
    let applied = 0;
    let crossings = 0;
    events.forEach((ev, i) => {
      if (!isCrossing(ev)) return;
      state = applyEvents(state, events.slice(applied, i + 1));
      applied = i + 1;
      crossings++;
      const rows = selectDriverRows(state);
      const where = `lap ${state.topics.LapCount?.CurrentLap}, ${new Date(ev.t).toISOString()}`;
      // Ordered by Line, the tower reads 1 to 10.
      expect(
        rows.map((r) => r.position),
        where,
      ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      // Only the leader shows the lap; everyone else is a positive time behind.
      for (const r of rows) {
        for (const value of [r.gapToLeader, r.interval]) {
          if (value === undefined) continue;
          expect(value, `${r.tla} P${r.position}, ${where}`).toMatch(
            r.position === 1 ? /^LAP \d+$/ : /^\+\d+\.\d{3}$/,
          );
        }
      }
    });
    expect(crossings).toBe(200);
  });
});
