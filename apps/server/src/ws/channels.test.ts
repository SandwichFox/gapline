import { describe, expect, it } from 'vitest';
import { Channels, type Watch } from './channels';

const replay = (t: number, playing = true): Watch => ({
  mode: 'replay',
  sessionId: 'r1',
  t,
  playing,
  speed: 1,
});

describe('Channels', () => {
  it('passes what a dashboard watches on to its followers, also to late ones', () => {
    const channels = new Channels();
    const seen: Watch[] = [];
    const unfollow = channels.follow('key-0123456789abcdef', (w) => seen.push(w));
    const dashboard = channels.publisher('key-0123456789abcdef');
    dashboard.publish(replay(1000), true);
    expect(seen).toEqual([replay(1000)]);

    const late: Watch[] = [];
    channels.follow('key-0123456789abcdef', (w) => late.push(w));
    expect(late).toEqual([replay(1000)]);
    // Other channels hear nothing.
    const other: Watch[] = [];
    channels.follow('other-0123456789abcdef', (w) => other.push(w));
    dashboard.publish(replay(2000), false);
    expect(other).toEqual([]);
    expect(seen.at(-1)).toEqual(replay(2000));
    unfollow();
  });

  it('follows the dashboard last used, not one ticking along in the background', () => {
    const channels = new Channels();
    const seen: Watch[] = [];
    channels.follow('key-0123456789abcdef', (w) => seen.push(w));
    const a = channels.publisher('key-0123456789abcdef');
    const b = channels.publisher('key-0123456789abcdef');
    a.publish(replay(1000), true);
    b.publish({ mode: 'live', delayMs: 0 }, true);
    // A's clock ticks on, but B was used last.
    a.publish(replay(2000), false);
    expect(seen.at(-1)).toEqual({ mode: 'live', delayMs: 0 });
    // Pausing A makes it the followed dashboard again.
    a.publish(replay(2500, false), true);
    expect(seen.at(-1)).toEqual(replay(2500, false));
    // Once A is gone, B's updates count again.
    a.release();
    b.publish({ mode: 'live', delayMs: 5000 }, false);
    expect(seen.at(-1)).toEqual({ mode: 'live', delayMs: 5000 });
  });

  it('keeps a channel while anyone uses it, and the last state for its followers', () => {
    const channels = new Channels();
    const dashboard = channels.publisher('key-0123456789abcdef');
    dashboard.publish(replay(1000), true);
    const unfollow = channels.follow('key-0123456789abcdef', () => {});
    dashboard.release();
    expect(channels.size).toBe(1);
    const seen: Watch[] = [];
    channels.follow('key-0123456789abcdef', (w) => seen.push(w))();
    expect(seen).toEqual([replay(1000)]);
    unfollow();
    expect(channels.size).toBe(0);
  });
});
