import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OVERLAY,
  overlayPath,
  overlayQuery,
  parseOverlay,
  PRESETS,
  presetOf,
  type OverlayOptions,
} from './params';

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

  it('places widgets on a 3×3 grid, each at its own size, at a distance from the edge', () => {
    const o = parseOverlay('w=leaderboard:ml:1.25,map:mc,session:tc:1,messages:bc:9&edge=16');
    expect(o.layout).toEqual({ leaderboard: 'ml', map: 'mc', session: 'tc', messages: 'bc' });
    // At its default size a widget keeps none; out-of-range sizes are clamped.
    expect(o.sizes).toEqual({ leaderboard: 1.25, messages: 2 });
    expect(o.edge).toBe(16);
    expect(parseOverlay('edge=500').edge).toBe(120);
    expect(parseOverlay('edge=x').edge).toBe(32);
    expect(overlayQuery(o)).toBe('w=leaderboard:ml:1.25,session:tc,messages:bc:2,map:mc&edge=16');
    // The defaults stay out of the URL.
    expect(overlayQuery(parseOverlay('w=map:mr'))).toBe('w=map:mr');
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
      layout: { leaderboard: 'tr', messages: 'bc', map: 'ml' },
      sizes: { map: 0.8 },
      edge: 48,
    };
    expect(overlayQuery(o, 'session')).toBe(`key=${KEY}&lang=de&weather=1`);
    expect(overlayPath(o, 'leaderboard')).toBe(`/overlay/leaderboard?key=${KEY}&lang=de&fav=VER&rows=10`);
    const full = parseOverlay(overlayQuery(o));
    expect(full).toEqual({ ...o, radius: undefined });
  });

  it('knows the F1 TV look and which cars the lap card shows', () => {
    const o = parseOverlay('look=f1tv&car=pia,nor,pia,x,ver,lec&w=leaderboard:tl,lap:bc');
    // Each once, three at most.
    expect(o).toMatchObject({
      look: 'f1tv',
      cars: ['PIA', 'NOR', 'VER'],
      layout: { leaderboard: 'tl', lap: 'bc' },
    });
    expect(overlayPath(o, 'lap')).toBe('/overlay/lap?look=f1tv&car=PIA,NOR,VER');
    expect(overlayPath(o, 'leaderboard')).toBe('/overlay/leaderboard?look=f1tv');
    // One car, as before.
    expect(parseOverlay('car=pia').cars).toEqual(['PIA']);
    expect(parseOverlay('car=toolong').cars).toEqual([]);
  });

  it('knows which fight the battle shows and how many cars the tyres list', () => {
    const o = parseOverlay('pair=nor,pia,ver&rows=10&w=battle:bc,strategy:mr');
    // Two at most.
    expect(o.pair).toEqual(['NOR', 'PIA']);
    expect(overlayPath(o, 'battle')).toBe('/overlay/battle?pair=NOR,PIA');
    expect(overlayPath(o, 'strategy')).toBe('/overlay/strategy?rows=10');
    expect(o.layout).toEqual({ battle: 'bc', strategy: 'mr' });
    // The results and the pit stops read only the favourites.
    expect(overlayPath(parseOverlay('fav=val&rows=10&w=results:mc'), 'results')).toBe(
      '/overlay/results?fav=VAL',
    );
    expect(overlayPath(parseOverlay('fav=val&rows=10&w=pits:bl'), 'pits')).toBe('/overlay/pits?fav=VAL');
  });

  it('lets widgets on one spot take turns, every so many seconds', () => {
    const o = parseOverlay('w=battle:bc,strategy:bc,lap:bc&cycle=20');
    expect(o.cycle).toBe(20);
    expect(overlayQuery(o)).toBe('w=lap:bc,battle:bc,strategy:bc&cycle=20');
    // Only the full screen has spots to share.
    expect(overlayPath(o, 'battle')).toBe('/overlay/battle');
    expect(parseOverlay('cycle=1').cycle).toBe(5);
    expect(parseOverlay('cycle=0').cycle).toBe(0);
    expect(parseOverlay('').cycle).toBe(0);
    // Or chosen automatically.
    expect(parseOverlay('').auto).toBe(false);
    expect(overlayQuery(parseOverlay('w=battle:tr,pits:tr&auto=1'))).toBe('w=battle:tr,pits:tr&auto=1');
  });

  it('knows a preset when the layout is one', () => {
    const race = { ...DEFAULT_OVERLAY, ...PRESETS.race };
    expect(presetOf(race)).toBe('race');
    expect(race.auto).toBe(true);
    expect(presetOf({ ...race, auto: false })).toBeUndefined();
    expect(presetOf({ ...race, layout: { ...race.layout, map: 'bl' } })).toBeUndefined();
    expect(presetOf({ ...DEFAULT_OVERLAY, ...PRESETS.minimal })).toBe('minimal');
  });

  it('starts a replay of its own at a moment, held still: the manager’s examples', () => {
    const o = parseOverlay('replay=demo-race&lap=10&after=30&pause=1');
    expect(o.source).toEqual({ kind: 'replay', id: 'demo-race', lap: 10, after: 30, paused: true });
    expect(overlayQuery(o, 'pits')).toBe('replay=demo-race&lap=10&after=30&pause=1');
    expect(parseOverlay('replay=demo-race&at=end').source).toEqual({
      kind: 'replay',
      id: 'demo-race',
      lap: undefined,
      at: 'end',
    });
  });
});
