// Stream overlays are configured entirely in their URL: OBS's browser source has its own storage,
// so nothing set in the app reaches it. These read and write those URLs.

import { LANGUAGES, type Language } from '../i18n/languages';

export const WIDGETS = [
  'leaderboard',
  'session',
  'messages',
  'map',
  'lap',
  'battle',
  'strategy',
  'results',
  'pits',
  'championship',
  'prediction',
  'telemetry',
  'grid',
  'title',
] as const;
export type Widget = (typeof WIDGETS)[number];

/** Where a widget sits on the full-screen overlay: a 3×3 grid, top to bottom, left to right. */
export const POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'] as const;
export type Position = (typeof POSITIONS)[number];

export type OverlaySource =
  /** What the dashboard with this overlay key plays. */
  | { kind: 'follow'; key: string }
  /**
   * A replay of its own (previews, examples, tests): from a lap (and so many seconds into it) or
   * its end, held still or playing.
   */
  | { kind: 'replay'; id: string; lap?: number; after?: number; at?: 'end'; paused?: boolean }
  | { kind: 'live'; delayMs: number };

export interface OverlayOptions {
  source: OverlaySource;
  /** TV graphics, the F1 TV broadcast's of 2025 as they are, or the app's look. */
  look: 'broadcast' | 'f1tv' | 'app';
  /** For the app look: the corners of the app's panels. */
  radius?: number;
  accent: string;
  lang: Language;
  /** Everything larger or smaller, for canvases other than 1080p. */
  scale: number;
  /** Highlighted drivers (TLAs). */
  favorites: string[];
  /** Leaderboard: how many cars, and the gap to the car ahead or to the leader. */
  rows: number;
  gap: 'interval' | 'leader';
  tyres: boolean;
  /** Session bar: track and air temperature. */
  weather: boolean;
  /** Messages: race control, team radio, and how long each stays. */
  rc: boolean;
  radio: boolean;
  secs: number;
  /** Track map: driver codes next to the dots. */
  labels: boolean;
  /**
   * Lap card: up to three cars (TLAs), each on a card of its own while it drives a timed lap; none
   * for the featured one (the player's, the first favourite, the leader).
   */
  cars: string[];
  /**
   * Battle: two cars (TLAs), or one car's closest fight; none for the highest-placed fight within a
   * second (the player's and the favourites' first).
   */
  pair: string[];
  /** Championship: the drivers' or the teams', and how many from the top. */
  standings: 'drivers' | 'teams';
  top: number;
  /** Telemetry: the car (TLA); none for the featured one (the player's, the first favourite, the leader). */
  driver?: string;
  /** Full screen: which widgets, where, how large (1 = as the rest), and how far from the edge (px at 1080p). */
  layout: Partial<Record<Widget, Position>>;
  sizes: Partial<Record<Widget, number>>;
  edge: number;
  /**
   * Widgets on the same spot: stacked (0), or taking turns, each this many seconds, skipping one
   * with nothing to show.
   */
  cycle: number;
  /**
   * Widgets on the same spot chosen automatically: the one that matters most right now (a pit
   * stop, a fresh message, a close fight), those as urgent as each other taking turns every
   * `cycle` seconds (15 if none).
   */
  auto: boolean;
}

export const SIZE = { min: 0.5, max: 2 };
export const EDGE = { min: 0, max: 120, default: 32 };
/** Seconds each widget on a spot shows when they take turns. */
export const CYCLE = { min: 5, max: 120 };

export const DEFAULT_LAYOUT: Partial<Record<Widget, Position>> = {
  leaderboard: 'tl',
  session: 'tc',
  messages: 'bc',
  map: 'br',
};

export const DEFAULT_OVERLAY: OverlayOptions = {
  source: { kind: 'live', delayMs: 0 },
  look: 'broadcast',
  accent: '#e10600',
  lang: 'en',
  scale: 1,
  favorites: [],
  rows: 22,
  gap: 'interval',
  tyres: true,
  weather: false,
  rc: true,
  radio: true,
  secs: 10,
  labels: true,
  cars: [],
  pair: [],
  standings: 'drivers',
  top: 10,
  layout: DEFAULT_LAYOUT,
  sizes: {},
  edge: EDGE.default,
  cycle: 0,
  auto: false,
};

/** The options each widget reads; the rest stays out of its URL. */
const WIDGET_KEYS: Record<Widget, (keyof OverlayOptions)[]> = {
  leaderboard: ['rows', 'gap', 'tyres', 'favorites'],
  session: ['weather'],
  messages: ['rc', 'radio', 'secs'],
  map: ['labels', 'favorites'],
  lap: ['cars', 'favorites'],
  battle: ['pair', 'favorites'],
  strategy: ['rows', 'favorites'],
  results: ['favorites'],
  pits: ['favorites'],
  championship: ['standings', 'top', 'favorites'],
  prediction: ['top', 'favorites'],
  telemetry: ['driver', 'favorites'],
  grid: ['favorites'],
  title: ['favorites'],
};

/**
 * Ready-made full-screen layouts. Widgets that go together share a spot: the battle with the pit
 * stops beside it; the grid before the start and the results after the flag, chosen automatically.
 */
export const PRESETS = {
  race: {
    layout: {
      leaderboard: 'tl',
      session: 'tc',
      battle: 'tr',
      pits: 'tr',
      map: 'br',
      messages: 'bc',
      grid: 'mc',
      results: 'mc',
    },
    cycle: 0,
    auto: true,
  },
  quali: {
    layout: { leaderboard: 'tl', session: 'tc', lap: 'tr', map: 'br', messages: 'bc', results: 'mc' },
    cycle: 0,
    auto: false,
  },
  practice: {
    layout: { leaderboard: 'tl', session: 'tc', lap: 'tr', map: 'br', messages: 'bc' },
    cycle: 0,
    auto: false,
  },
  minimal: { layout: { leaderboard: 'tl', session: 'tc' }, cycle: 0, auto: false },
  data: {
    layout: { leaderboard: 'tl', session: 'tc', championship: 'tr', telemetry: 'bc', map: 'br' },
    cycle: 0,
    auto: false,
  },
} satisfies Record<string, { layout: Partial<Record<Widget, Position>>; cycle: number; auto: boolean }>;
export type Preset = keyof typeof PRESETS;

/** The preset a layout is, if it is one (whatever the widgets' sizes). */
export function presetOf(o: Pick<OverlayOptions, 'layout' | 'cycle' | 'auto'>): Preset | undefined {
  return (Object.keys(PRESETS) as Preset[]).find((k) => {
    const p: { layout: Partial<Record<Widget, Position>>; cycle: number; auto: boolean } = PRESETS[k];
    return p.cycle === o.cycle && p.auto === o.auto && WIDGETS.every((w) => p.layout[w] === o.layout[w]);
  });
}

/** How many cars the lap card follows at most. */
export const LAP_CARS = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: string | null, lo: number, hi: number, fallback: number) => {
  const n = v === null || v.trim() === '' ? NaN : Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
};
const flag = (v: string | null, fallback: boolean) => (v === null ? fallback : v !== '0' && v !== 'false');
const oneOf = <T extends string>(v: string | null, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;
/** Driver codes, e.g. `nor,pia`: upper case, each once, the rest dropped. */
const tlas = (v: string | null) => [
  ...new Set(
    (v ?? '')
      .split(',')
      .map((f) => f.trim().toUpperCase())
      .filter((f) => /^[A-Z]{3}$/.test(f)),
  ),
];

export function parseOverlay(search: URLSearchParams | string): OverlayOptions {
  const p = typeof search === 'string' ? new URLSearchParams(search) : search;
  const d = DEFAULT_OVERLAY;
  const key = p.get('key');
  const replay = p.get('replay');
  const source: OverlaySource =
    key && /^[A-Za-z0-9_-]{16,64}$/.test(key)
      ? { kind: 'follow', key }
      : replay
        ? {
            kind: 'replay',
            id: replay,
            lap: p.has('lap') ? num(p.get('lap'), 1, 200, 1) : undefined,
            ...(p.has('after') ? { after: num(p.get('after'), 0, 600, 0) } : {}),
            ...(p.get('at') === 'end' ? { at: 'end' as const } : {}),
            ...(flag(p.get('pause'), false) ? { paused: true } : {}),
          }
        : { kind: 'live', delayMs: num(p.get('delay'), 0, 4 * 3600, 0) * 1000 };
  const accent = p.get('accent');
  const radius = p.get('radius');
  const layout: OverlayOptions['layout'] = {};
  const sizes: OverlayOptions['sizes'] = {};
  // widget:spot or widget:spot:size, e.g. leaderboard:ml:1.25
  for (const part of (p.get('w') ?? '').split(',')) {
    const [w, pos, size] = part.split(':');
    if (!WIDGETS.includes(w as Widget) || !POSITIONS.includes(pos as Position)) continue;
    layout[w as Widget] = pos as Position;
    const k = Math.round(num(size ?? null, SIZE.min, SIZE.max, 1) * 100) / 100;
    if (k !== 1) sizes[w as Widget] = k;
  }
  return {
    source,
    look: oneOf(p.get('look'), ['broadcast', 'f1tv', 'app'] as const, d.look),
    radius: radius === null ? undefined : num(radius, 0, 28, 8),
    accent: accent && /^[0-9a-f]{6}$/i.test(accent) ? `#${accent.toLowerCase()}` : d.accent,
    lang: oneOf(p.get('lang'), LANGUAGES, d.lang),
    scale: num(p.get('scale'), 0.5, 3, d.scale),
    favorites: tlas(p.get('fav')),
    rows: Math.round(num(p.get('rows'), 1, 22, d.rows)),
    gap: oneOf(p.get('gap'), ['interval', 'leader'] as const, d.gap),
    tyres: flag(p.get('tyres'), d.tyres),
    weather: flag(p.get('weather'), d.weather),
    rc: flag(p.get('rc'), d.rc),
    radio: flag(p.get('radio'), d.radio),
    secs: Math.round(num(p.get('secs'), 3, 60, d.secs)),
    labels: flag(p.get('labels'), d.labels),
    cars: tlas(p.get('car')).slice(0, LAP_CARS),
    pair: tlas(p.get('pair')).slice(0, 2),
    standings: oneOf(p.get('standings'), ['drivers', 'teams'] as const, d.standings),
    top: Math.round(num(p.get('top'), 1, 22, d.top)),
    driver: tlas(p.get('driver'))[0],
    layout: p.has('w') ? layout : d.layout,
    sizes,
    edge: Math.round(num(p.get('edge'), EDGE.min, EDGE.max, d.edge)),
    cycle: p.get('cycle') === '0' ? 0 : Math.round(num(p.get('cycle'), CYCLE.min, CYCLE.max, d.cycle)),
    auto: flag(p.get('auto'), d.auto),
  };
}

/**
 * The query string of an overlay: the source, the look, and the options of `widget` (all widgets'
 * for the full-screen overlay), leaving out what is at its default.
 */
export function overlayQuery(o: OverlayOptions, widget?: Widget): string {
  const d = DEFAULT_OVERLAY;
  const p = new URLSearchParams();
  if (o.source.kind === 'follow') p.set('key', o.source.key);
  else if (o.source.kind === 'replay') {
    p.set('replay', o.source.id);
    if (o.source.lap) p.set('lap', String(o.source.lap));
    if (o.source.after) p.set('after', String(o.source.after));
    if (o.source.at) p.set('at', o.source.at);
    if (o.source.paused) p.set('pause', '1');
  } else if (o.source.delayMs) p.set('delay', String(Math.round(o.source.delayMs / 1000)));
  if (o.look !== d.look) p.set('look', o.look);
  if (o.look === 'app' && o.radius !== undefined) p.set('radius', String(o.radius));
  if (o.accent !== d.accent) p.set('accent', o.accent.replace('#', ''));
  if (o.lang !== d.lang) p.set('lang', o.lang);
  if (o.scale !== d.scale) p.set('scale', String(o.scale));
  const keys = new Set(widget ? WIDGET_KEYS[widget] : WIDGETS.flatMap((w) => WIDGET_KEYS[w]));
  if (keys.has('favorites') && o.favorites.length) p.set('fav', o.favorites.join(','));
  if (keys.has('rows') && o.rows !== d.rows) p.set('rows', String(o.rows));
  if (keys.has('gap') && o.gap !== d.gap) p.set('gap', o.gap);
  for (const k of ['tyres', 'weather', 'rc', 'radio', 'labels'] as const)
    if (keys.has(k) && o[k] !== d[k]) p.set(k, o[k] ? '1' : '0');
  if (keys.has('secs') && o.secs !== d.secs) p.set('secs', String(o.secs));
  if (keys.has('cars') && o.cars.length) p.set('car', o.cars.join(','));
  if (keys.has('pair') && o.pair.length) p.set('pair', o.pair.join(','));
  if (keys.has('standings') && o.standings !== d.standings) p.set('standings', o.standings);
  if (keys.has('top') && o.top !== d.top) p.set('top', String(o.top));
  if (keys.has('driver') && o.driver) p.set('driver', o.driver);
  if (!widget) {
    p.set(
      'w',
      WIDGETS.filter((w) => o.layout[w])
        .map((w) => {
          const size = o.sizes[w];
          return `${w}:${o.layout[w]}${size && size !== 1 ? `:${size}` : ''}`;
        })
        .join(','),
    );
    if (o.edge !== d.edge) p.set('edge', String(o.edge));
    if (o.cycle) p.set('cycle', String(o.cycle));
    if (o.auto) p.set('auto', '1');
  }
  // ":" and "," need no escaping in a query, and the URL stays readable.
  return p.toString().replace(/%3A/g, ':').replace(/%2C/g, ',');
}

/** The path of an overlay: one widget, or the full screen. */
export function overlayPath(o: OverlayOptions, widget?: Widget): string {
  const q = overlayQuery(o, widget);
  return `/overlay${widget ? `/${widget}` : ''}${q ? `?${q}` : ''}`;
}
