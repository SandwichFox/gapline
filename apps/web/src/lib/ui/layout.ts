// Dashboard layout: panel positions on a 12-column grid, presets, and per-panel visibility.

// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import './storage-migration';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const PANEL_IDS = [
  'timing',
  'map',
  'raceControl',
  'weather',
  'radar',
  'radio',
  'charts',
  'telemetry',
  'tyres',
  'pits',
  'wheel',
  'undercut',
  'sandbox',
  'battles',
  'h2h',
  'championship',
  'prediction',
  'stopBoard',
  'lapCompare',
  'longRuns',
  'qualiProjection',
  'driver',
  'grid',
  'carStatus',
] as const;
export type PanelId = (typeof PANEL_IDS)[number];

export interface PanelPlacement {
  i: PanelId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PresetId = 'race' | 'quali' | 'strategy' | 'minimal' | 'practice' | 'game';
export const PRESET_IDS: PresetId[] = ['race', 'quali', 'strategy', 'minimal', 'practice', 'game'];

const p = (i: PanelId, x: number, y: number, w: number, h: number): PanelPlacement => ({ i, x, y, w, h });

/**
 * Row height is 30px; a panel of h rows is h*30 + (h-1)*8 px tall. The telemetry gauge is at most
 * 256px square, so 7 rows are enough for it.
 */
export const PRESETS: Record<PresetId, PanelPlacement[]> = {
  race: [
    p('timing', 0, 0, 7, 22),
    p('map', 7, 0, 5, 11),
    p('raceControl', 7, 11, 5, 11),
    p('charts', 0, 22, 5, 11),
    p('telemetry', 5, 22, 3, 7),
    p('weather', 5, 29, 3, 4),
    p('radio', 8, 22, 4, 11),
    p('wheel', 0, 33, 5, 16),
    p('undercut', 5, 33, 4, 10),
    p('battles', 5, 43, 4, 6),
    p('pits', 9, 33, 3, 16),
    p('tyres', 0, 49, 12, 13),
    p('prediction', 0, 62, 6, 16),
  ],
  // Weather is in the header; the cut-off panel and tyre strategy need room for a full field.
  quali: [
    p('timing', 0, 0, 8, 22),
    p('qualiProjection', 8, 0, 4, 22),
    p('map', 0, 22, 4, 11),
    p('raceControl', 4, 22, 4, 11),
    p('telemetry', 8, 22, 4, 7),
    p('lapCompare', 0, 33, 8, 22),
    p('h2h', 8, 29, 4, 14),
    p('radio', 8, 43, 4, 12),
    p('tyres', 0, 55, 6, 14),
    p('charts', 6, 55, 6, 14),
  ],
  practice: [
    p('timing', 0, 0, 7, 22),
    p('longRuns', 7, 0, 5, 22),
    p('map', 0, 22, 4, 11),
    p('raceControl', 4, 22, 4, 11),
    p('weather', 8, 22, 4, 4),
    p('tyres', 8, 26, 4, 7),
    p('lapCompare', 0, 33, 12, 22),
    p('charts', 0, 55, 6, 11),
    p('radio', 6, 55, 6, 11),
  ],
  strategy: [
    p('timing', 0, 0, 5, 22),
    p('wheel', 5, 0, 4, 16),
    p('undercut', 9, 0, 3, 14),
    p('stopBoard', 9, 14, 3, 14),
    p('pits', 5, 16, 4, 12),
    p('battles', 0, 22, 5, 6),
    p('h2h', 0, 28, 5, 14),
    p('tyres', 5, 28, 7, 14),
    p('charts', 0, 42, 6, 11),
    p('raceControl', 6, 42, 6, 11),
    p('prediction', 0, 53, 6, 16),
    p('sandbox', 0, 69, 12, 24),
  ],
  // F1 25 sessions: the player's car next to the timing.
  game: [
    p('timing', 0, 0, 7, 22),
    p('map', 7, 0, 5, 11),
    p('carStatus', 7, 11, 5, 17),
    p('telemetry', 0, 22, 3, 7),
    p('battles', 0, 29, 3, 4),
    p('raceControl', 3, 22, 4, 11),
    p('charts', 7, 28, 5, 17),
    p('tyres', 0, 33, 7, 12),
    p('prediction', 0, 45, 7, 16),
  ],
  minimal: [
    p('timing', 0, 0, 8, 22),
    p('raceControl', 8, 0, 4, 14),
    p('weather', 8, 14, 4, 4),
    p('map', 8, 18, 4, 9),
  ],
};

/** A layout saved under a name by the user. */
export interface UserPreset {
  id: string;
  name: string;
  placements: PanelPlacement[];
}

export const MAX_USER_PRESETS = 20;
const NAME_MAX = 40;

export type ActivePreset = PresetId | 'custom' | `user:${string}`;

export interface LayoutState {
  preset: ActivePreset;
  placements: PanelPlacement[];
  userPresets: UserPreset[];
  editing: boolean;
  applyPreset(id: PresetId): void;
  /** Saves the current layout under a name; returns its id, or undefined when the list is full. */
  saveUserPreset(name: string): string | undefined;
  applyUserPreset(id: string): void;
  renameUserPreset(id: string, name: string): void;
  /** Replaces a saved layout with the current one. */
  overwriteUserPreset(id: string): void;
  deleteUserPreset(id: string): void;
  setPlacements(placements: PanelPlacement[]): void;
  togglePanel(id: PanelId): void;
  /** Adds a panel at the bottom, full width, unless it is already shown. */
  showPanel(id: PanelId, h?: number): void;
  setEditing(editing: boolean): void;
}

const knownPanels = (placements: PanelPlacement[]) =>
  placements.filter((x) => (PANEL_IDS as readonly string[]).includes(x.i));
const cleanName = (name: string) => name.trim().slice(0, NAME_MAX);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** The stored layout, brought up to date. */
export function restoreLayout(persisted: unknown, current: LayoutState): LayoutState {
  const saved = (persisted ?? {}) as Partial<LayoutState>;
  // A built-in preset is never changed in place (editing makes it custom), so it comes back as it
  // is now defined. Panels that no longer exist are dropped, also from saved layouts.
  const builtIn = (PRESET_IDS as string[]).includes(saved.preset ?? '');
  const placements = builtIn
    ? PRESETS[saved.preset as PresetId]
    : knownPanels(saved.placements ?? current.placements);
  const userPresets = (saved.userPresets ?? [])
    .filter((u) => u && typeof u.id === 'string' && typeof u.name === 'string')
    .map((u) => ({ ...u, placements: knownPanels(u.placements ?? []) }));
  return { ...current, ...saved, placements, userPresets };
}

export const useLayout = create<LayoutState>()(
  persist(
    (set, get) => ({
      preset: 'race',
      placements: PRESETS.race,
      userPresets: [],
      editing: false,
      applyPreset: (id) => set({ preset: id, placements: PRESETS[id] }),
      saveUserPreset: (name) => {
        const { userPresets, placements } = get();
        if (userPresets.length >= MAX_USER_PRESETS || !cleanName(name)) return undefined;
        const id = newId();
        set({
          userPresets: [...userPresets, { id, name: cleanName(name), placements }],
          preset: `user:${id}`,
        });
        return id;
      },
      applyUserPreset: (id) => {
        const saved = get().userPresets.find((u) => u.id === id);
        if (saved) set({ placements: saved.placements, preset: `user:${id}` });
      },
      renameUserPreset: (id, name) => {
        if (!cleanName(name)) return;
        set({
          userPresets: get().userPresets.map((u) => (u.id === id ? { ...u, name: cleanName(name) } : u)),
        });
      },
      overwriteUserPreset: (id) => {
        const { placements } = get();
        set({
          userPresets: get().userPresets.map((u) => (u.id === id ? { ...u, placements } : u)),
          preset: `user:${id}`,
        });
      },
      deleteUserPreset: (id) => {
        const { preset, userPresets } = get();
        set({
          userPresets: userPresets.filter((u) => u.id !== id),
          preset: preset === `user:${id}` ? 'custom' : preset,
        });
      },
      setPlacements: (placements) => set({ placements, preset: 'custom' }),
      togglePanel: (id) => {
        const { placements } = get();
        if (placements.some((x) => x.i === id)) {
          set({ placements: placements.filter((x) => x.i !== id), preset: 'custom' });
        } else {
          const bottom = Math.max(0, ...placements.map((x) => x.y + x.h));
          set({ placements: [...placements, p(id, 0, bottom, 6, 12)], preset: 'custom' });
        }
      },
      showPanel: (id, h = 12) => {
        const { placements } = get();
        if (placements.some((x) => x.i === id)) return;
        const bottom = Math.max(0, ...placements.map((x) => x.y + x.h));
        set({ placements: [...placements, p(id, 0, bottom, 12, h)], preset: 'custom' });
      },
      setEditing: (editing) => set({ editing }),
    }),
    {
      name: 'gapline.layout',
      version: 1,
      partialize: (s) => ({ preset: s.preset, placements: s.placements, userPresets: s.userPresets }),
      merge: (persisted, current) => restoreLayout(persisted, current),
    },
  ),
);
