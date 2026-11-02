import { expect, it } from 'vitest';
import { assumptionSpread, exchangeRange, type CarSpread } from './uncertainty';
import type { CarModel } from './undercut';

const car: CarModel = { paceMs: 90000, degMs: 50, freshGainMs: 1000, freshDegMs: 40, warmupMs: 300 };
const zero: CarSpread = { paceMs: 0, degMs: 0, freshGainMs: 0, freshDegMs: 0, warmupMs: 0 };
const opts = { attacker: car, defender: car, gapMs: 500, pitLossMs: 22000, k: 1, kind: 'undercut' as const };

it('collapses to the central model with no uncertainty', () => {
  const r = exchangeRange({ ...opts, attackerSpread: zero, defenderSpread: zero, pitSpreadMs: 0 });
  expect(r.lowMs).toBe(r.marginMs);
  expect(r.highMs).toBe(r.marginMs);
});
it('includes independent stop variation and wider fallback assumptions', () => {
  const measured = { ...zero, paceMs: assumptionSpread('measured', 'paceMs') };
  const fallback = { ...zero, paceMs: assumptionSpread('default', 'paceMs') };
  const a = exchangeRange({ ...opts, attackerSpread: measured, defenderSpread: measured, pitSpreadMs: 500 });
  const b = exchangeRange({ ...opts, attackerSpread: fallback, defenderSpread: fallback, pitSpreadMs: 500 });
  expect(a.lowMs).toBeLessThan(0);
  expect(a.highMs).toBeGreaterThan(0);
  expect(b.lowMs).toBeLessThan(a.lowMs);
  expect(b.highMs).toBeGreaterThan(a.highMs);
  expect(a.lowMs).toBeLessThanOrEqual(a.marginMs - 1000);
});
