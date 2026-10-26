// User preferences, persisted per browser.

import type { AlertKind, ScheduleSession } from '@f1dash/core';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_APPEARANCE, type Appearance } from './appearance';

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

export interface Settings extends Appearance {
  theme: 'dark' | 'light' | 'system';
  language: 'auto' | 'en' | 'de';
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
  /** Race control messages in German when the interface is German. */
  rcTranslate: boolean;
  /** Team radio transcripts in German (in the German interface). */
  radioTranslate: boolean;
  liveDelayMs: number;
  delayPresets: DelayPreset[];
  /** This device receives push notifications. */
  pushEnabled: boolean;
  pushKinds: AlertKind[];
  /** Car-specific notifications only for favourite drivers (all drivers when there are none). */
  pushFavoritesOnly: boolean;
  /** Push reminders before sessions of these kinds start, this many minutes ahead. */
  reminderKinds: ScheduleSession['kind'][];
  reminderLeadMin: number;
  set(patch: Partial<Omit<Settings, 'set' | 'toggleFavorite' | 'toggleColumn'>>): void;
  toggleFavorite(tla: string): void;
  toggleColumn(id: ColumnId): void;
}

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

export const useSettings = create<Settings>()(
  persist(
    (set, get) => ({
      ...DEFAULT_APPEARANCE,
      theme: 'dark',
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
      rcTranslate: true,
      radioTranslate: true,
      liveDelayMs: 0,
      delayPresets: [],
      pushEnabled: false,
      pushKinds: ['red', 'sc', 'vsc', 'start', 'chequered', 'penalty', 'undercut'],
      pushFavoritesOnly: true,
      reminderKinds: [],
      reminderLeadMin: 15,
      set: (patch) => set(patch),
      toggleFavorite: (tla) => {
        const favs = get().favorites;
        set({ favorites: favs.includes(tla) ? favs.filter((f) => f !== tla) : [...favs, tla] });
      },
      toggleColumn: (id) => set({ columns: { ...get().columns, [id]: !get().columns[id] } }),
    }),
    {
      name: 'f1dash.settings',
      version: 2,
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        // The roomier layout doubled the default space between panels.
        if (version < 2 && p.panelGap === 8) p.panelGap = 16;
        return p as Settings;
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        return { ...current, ...p, columns: { ...DEFAULT_COLUMNS, ...p.columns } };
      },
    },
  ),
);
