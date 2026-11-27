import { describe, expect, it } from 'vitest';
import { RETRY_AFTER, signInDue } from './sign-in';
import type { State } from './sync';

const NOW = 1_800_000_000_000;
const HOUR = 3600_000;
const credentials = { email: 'me@example.com', password: 'secret' };
const state = (dashboardLeft: number, problem?: State['problem']): State => ({
  checkedAt: NOW,
  problem,
  dashboard: { present: true, valid: dashboardLeft > 0, expiresAt: NOW + dashboardLeft },
  browser: { present: false, valid: false },
});

describe('when the extension signs in by itself', () => {
  it('signs in when the dashboard token runs out within a day', () => {
    expect(signInDue(credentials, state(10 * HOUR), undefined, NOW)).toBe(true);
    expect(signInDue(credentials, state(-HOUR), undefined, NOW)).toBe(true);
  });

  it('waits while the token has more than a day left, and without the email or password', () => {
    expect(signInDue(credentials, state(30 * HOUR), undefined, NOW)).toBe(false);
    expect(signInDue(undefined, state(HOUR), undefined, NOW)).toBe(false);
    expect(signInDue({ email: 'me@example.com', password: '' }, state(HOUR), undefined, NOW)).toBe(false);
  });

  it("doesn't sign in while the dashboard has a problem", () => {
    expect(signInDue(credentials, state(HOUR, 'unreachable'), undefined, NOW)).toBe(false);
  });

  it('tries again only some hours after the last try', () => {
    const last = { at: NOW - HOUR, result: 'failed' as const };
    expect(signInDue(credentials, state(HOUR), last, NOW)).toBe(false);
    expect(signInDue(credentials, state(HOUR), last, NOW - HOUR + RETRY_AFTER)).toBe(true);
  });
});
