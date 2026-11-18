// User preferences, persisted per browser.

// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import './storage-migration';

import type { AlertKind, ScheduleSession } from '@gapline/core';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_APPEARANCE, type Appearance } from './appearance';
import { DEFAULT_DESIGN, isDesign, type DesignId } from './designs';
import type { ThemeId } from './themes';
import type { Language } from '../../i18n/languages';

export type ColumnId =
  | 'gap'
  | 'lastLap'
  | 'bestLap'
  | 'sectors'
  | 'miniSectors'
  | 'theoBest'
  | 'tyre'
  | 'pits'
  | 'gained'
  | 'speedTrap';

/** The timing tower's views (f1cosmos calls them LAP, SECTOR, TIRE, CAR, GRID and Q). */
export type TowerView = 'lap' | 'sector' | 'tire' | 'car' | 'grid' | 'quali';

export interface DelayPreset {
  name: string;
  delayMs: number;
}

/** Which of a replay's key moments show: all, or one kind. */
export type MomentFilter = 'all' | 'passes' | 'pits' | 'fastest' | 'control';

export interface Settings extends Appearance {
  /** Dark, light, the system's choice, or a colour theme (themes.ts). */
  theme: ThemeId;
  /** The F1 design or another (designs.ts); the colour theme applies to every design. */
  design: DesignId;
  /**
   * A custom design laid over `design` (customDesigns.ts): `server:<id>` or `local:<id>`. Not
   * made or checked by Gapline; `customDesignConsent` is the user's yes to that, asked once.
   */
  customDesign?: string;
  customDesignConsent: boolean;
  language: 'auto' | Language;
  timeZone: 'local' | 'track';
  speedUnit: 'kmh' | 'mph';
  tempUnit: 'c' | 'f';
  gapMode: 'gap' | 'interval';
  /** Driver TLAs (stable across seasons, unlike numbers). */
  favorites: string[];
  columns: Record<ColumnId, boolean>;
  towerView: TowerView;
  rcHideBlue: boolean;
  rcChime: boolean;
  rcNotifications: boolean;
  /** Race control messages in German when the interface is German. */
  rcTranslate: boolean;
  /** Team radio transcripts in German (in the German interface). */
  radioTranslate: boolean;
  liveDelayMs: number;
  /** What the live page shows: F1's live timing, or the F1 25 game sending to this server. */
  liveSource: 'f1' | 'game';
  /** Where the app opens: Live while something is live (smart), or always Home or Live. */
  openOn: 'smart' | 'home' | 'live';
  delayPresets: DelayPreset[];
  /** This device receives push notifications. */
  pushEnabled: boolean;
  pushKinds: AlertKind[];
  /** Car-specific notifications only for favourite drivers (all drivers when there are none). */
  pushFavoritesOnly: boolean;
  /** Push reminders before sessions of these kinds start, this many minutes ahead. */
  reminderKinds: ScheduleSession['kind'][];
  reminderLeadMin: number;
  /** Ties stream overlays to this browser's dashboard (see overlayKey()); empty until first used. */
  overlayKey: string;
  /** The overlay manager's choices, as an overlay query string. */
  overlayPrefs: string;
  /** Replays: the key moments strip under the player, and which of them it shows. */
  replayMoments: boolean;
  spoilerFree: boolean;
  momentFilter: MomentFilter;
  /** The track map's DRS / Straight Mode zones and their detection points. */
  mapZones: boolean;
  /** The dashboard's track map in 3D on Mapbox (when the server has a Mapbox token). */
  map3d: boolean;
  /** The 3D map's camera: the whole circuit, from above, or following the selected car. */
  map3dView: Map3dView;
  /** The 3D map's light: the sun's at the circuit at the session's time, or a fixed time of day. */
  map3dLight: Map3dLight;
  /** The 3D map's small map of the whole circuit, in the views that follow a car. */
  map3dMiniMap: boolean;
  /** The track maps' corner numbers and the cars' driver codes. */
  mapCorners: boolean;
  mapCodes: boolean;
  set(patch: Partial<Omit<Settings, 'set' | 'toggleFavorite' | 'toggleColumn'>>): void;
  toggleFavorite(tla: string): void;
  toggleColumn(id: ColumnId): void;
}

/** The 3D map's cameras; heli, chase and onboard follow the selected car. */
export const MAP3D_VIEWS = ['global', 'top', 'heli', 'chase', 'onboard'] as const;
export type Map3dView = (typeof MAP3D_VIEWS)[number];
export const MAP3D_LIGHTS = ['realtime', 'day', 'dawn', 'dusk', 'night'] as const;
export type Map3dLight = (typeof MAP3D_LIGHTS)[number];

export const DEFAULT_COLUMNS: Record<ColumnId, boolean> = {
  gap: true,
  lastLap: true,
  bestLap: true,
  sectors: true,
  miniSectors: true,
  tyre: true,
  pits: true,
  gained: true,
  speedTrap: false,
  theoBest: false,
};

/** A custom design's key as customDesigns.ts writes it. */
const isCustomKey = (value: unknown): value is string =>
  typeof value === 'string' && /^(server|local):[a-z0-9][a-z0-9_-]{0,63}$/.test(value);

export const useSettings = create<Settings>()(
  persist(
    (set, get) => ({
      ...DEFAULT_APPEARANCE,
      theme: 'dark',
      design: DEFAULT_DESIGN,
      customDesignConsent: false,
      language: 'auto',
      timeZone: 'local',
      speedUnit: 'kmh',
      tempUnit: 'c',
      gapMode: 'interval',
      favorites: [],
      columns: DEFAULT_COLUMNS,
      towerView: 'lap',
      rcHideBlue: true,
      rcChime: false,
      rcNotifications: true,
      rcTranslate: true,
      radioTranslate: true,
      liveDelayMs: 0,
      liveSource: 'f1',
      openOn: 'smart',
      delayPresets: [],
      pushEnabled: false,
      pushKinds: ['red', 'sc', 'vsc', 'rain', 'start', 'chequered', 'penalty', 'undercut'],
      pushFavoritesOnly: true,
      reminderKinds: [],
      reminderLeadMin: 15,
      overlayKey: '',
      overlayPrefs: '',
      replayMoments: true,
      spoilerFree: false,
      momentFilter: 'all',
      mapZones: true,
      map3d: false,
      map3dView: 'global',
      map3dLight: 'realtime',
      map3dMiniMap: true,
      mapCorners: true,
      mapCodes: true,
      set: (patch) => set(patch),
      toggleFavorite: (tla) => {
        const favs = get().favorites;
        set({ favorites: favs.includes(tla) ? favs.filter((f) => f !== tla) : [...favs, tla] });
      },
      toggleColumn: (id) => set({ columns: { ...get().columns, [id]: !get().columns[id] } }),
    }),
    {
      name: 'gapline.settings',
      version: 4,
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<Settings> & Record<string, unknown>;
        // The roomier layout doubled the default space between panels.
        if (version < 2 && p.panelGap === 8) p.panelGap = 16;
        // The Glass and Classic designs and their options gave way to the one F1 design.
        if (version < 3)
          for (const k of ['design', 'backdrop', 'glass', 'reduceTransparency', 'refraction']) delete p[k];
        // Following the selected car became the 3D map's helicopter view.
        if (version < 4) {
          if (p.map3dFollow === true) p.map3dView = 'heli';
          delete p.map3dFollow;
        }
        return p as Settings;
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        // A design this version doesn't know (one removed, or from a newer version) is the F1 design.
        const design = isDesign(p.design) ? p.design : DEFAULT_DESIGN;
        const customDesign = isCustomKey(p.customDesign) ? p.customDesign : undefined;
        return { ...current, ...p, design, customDesign, columns: { ...DEFAULT_COLUMNS, ...p.columns } };
      },
    },
  ),
);

/** A fresh overlay key: random, URL-safe, and made without crypto.randomUUID, which plain-HTTP pages lack. */
export function newOverlayKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/** This browser's overlay key, made on first use. */
export function overlayKey(): string {
  const s = useSettings.getState();
  if (s.overlayKey) return s.overlayKey;
  const key = newOverlayKey();
  s.set({ overlayKey: key });
  return key;
}
