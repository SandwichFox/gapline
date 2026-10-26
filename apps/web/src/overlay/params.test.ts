import { describe, expect, it } from 'vitest';
import { DEFAULT_OVERLAY, overlayPath, overlayQuery, parseOverlay, type OverlayOptions } from './params';

const KEY = 'abcdefghijklmnop_-12';

describe('overlay URLs', () => {
  it('reads what is set and keeps the defaults for the rest', () => {
    const o = parseOverlay(
      `key=${KEY}&look=app&accent=FF8000&lang=de&rows=10&gap=leader&tyres=0&fav=nor,pia,x`,
    );
    expect(o).toMatchObject({
      source: { kind: 'follow', key: KEY },
      look: 'app',
      accent: '#ff8000',
      lang: 'de',
      rows: 10,
      gap: 'leader',
      tyres: false,
      favorites: ['NOR', 'PIA'],
      radio: true,
      layout: DEFAULT_OVERLAY.layout,
    });
    expect(parseOverlay('')).toEqual(DEFAULT_OVERLAY);
  });

  it('chooses the source: the dashboard, a replay of its own, or live with a delay', () => {
    expect(parseOverlay('replay=demo-race&lap=12').source).toEqual({
      kind: 'replay',
      id: 'demo-race',
      lap: 12,
    });
    expect(parseOverlay('delay=45').source).toEqual({ kind: 'live', delayMs: 45_000 });
    // A key too short to be one is not followed.
    expect(parseOverlay('key=short').source.kind).toBe('live');
  });

  it('clamps or drops what makes no sense', () => {
    const o = parseOverlay(
      'scale=9&rows=0&secs=999&accent=red&look=neon&w=map:tl,leaderboard:middle,clock:tr',
    );
    expect(o).toMatchObject({ scale: 3, rows: 1, secs: 60, accent: '#e10600', look: 'broadcast' });
    expect(o.layout).toEqual({ map: 'tl' });
  });

  it('writes only what a widget reads, and reads back what it wrote', () => {
    const o: OverlayOptions = {
      ...DEFAULT_OVERLAY,
      source: { kind: 'follow', key: KEY },
      lang: 'de',
      rows: 10,
      weather: true,
      labels: false,
      favorites: ['VER'],
      layout: { leaderboard: 'tr', messages: 'bc' },
    };
    expect(overlayQuery(o, 'session')).toBe(`key=${KEY}&lang=de&weather=1`);
    expect(overlayPath(o, 'leaderboard')).toBe(`/overlay/leaderboard?key=${KEY}&lang=de&fav=VER&rows=10`);
    const full = parseOverlay(overlayQuery(o));
    expect(full).toEqual({ ...o, radius: undefined });
  });
});
