import { describe, expect, it } from 'vitest';
import { practiceRuns, Q_PARTS, qualifyingRuns, type Run } from './demo-sessions';

const end = (r: Run) => r.at + r.laps.reduce((t, l) => t + l.ms, 0);
/** The shortest a car stays in its garage between two runs. */
const GARAGE_MS = 60_000;

describe('the demo practice and qualifying', () => {
  it('sends no car out again before it is back in its garage for a while', () => {
    for (const plan of [practiceRuns(), qualifyingRuns()])
      for (const runs of Object.values(plan)) {
        const sorted = [...runs].sort((a, b) => a.at - b.at);
        for (let i = 1; i < sorted.length; i++)
          expect(sorted[i]!.at).toBeGreaterThanOrEqual(end(sorted[i - 1]!) + GARAGE_MS);
      }
  });

  it('starts every qualifying run in its part, and its push lap before the flag', () => {
    for (const runs of Object.values(qualifyingRuns()))
      for (const run of runs) {
        const part = Q_PARTS.find((p) => run.at >= p.start && run.at < p.end);
        expect(part).toBeDefined();
        expect(run.at + run.laps[0]!.ms).toBeLessThan(part!.end);
      }
  });
});
