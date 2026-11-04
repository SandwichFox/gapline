import { describe, expect, it } from 'vitest';
import { tokenCountdown } from './admin';

const H = 3_600_000;

describe('tokenCountdown', () => {
  it('is fine with a day or more left', () => {
    expect(tokenCountdown(3 * 24 * H + 4 * H + 5 * 60_000, 0)).toEqual({
      level: 'ok',
      days: 3,
      hours: 4,
      minutes: 5,
    });
    expect(tokenCountdown(24 * H, 0)?.level).toBe('ok');
  });

  it('warns under a day and says when it has expired', () => {
    expect(tokenCountdown(23 * H + 59 * 60_000, 0)).toEqual({
      level: 'soon',
      days: 0,
      hours: 23,
      minutes: 59,
    });
    expect(tokenCountdown(1000, 1000)?.level).toBe('expired');
    expect(tokenCountdown(0, 5000)?.level).toBe('expired');
    expect(tokenCountdown(undefined)).toBeUndefined();
  });
});
