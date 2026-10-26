// Dashboard layout: panel positions on a 12-column grid, presets, and per-panel visibility.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const PANEL_IDS = [
  'timing',
  'map',
  'raceControl',
  'weather',
  'radio',
  'charts',
  'telemetry',
  'tyres',
  'pits',
  'wheel',
  'undercut',
  'battles',
  'h2h',
  'championship',
  'stopBoard',
  'lapCompare',
  'longRuns',
  'qualiProjection',
] as const;
export type PanelId = (typeof PANEL_IDS)[number];

export interface PanelPlacement {
  i: PanelId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PresetId = 'race' | 'quali' | 'strategy' | 'minimal' | 'practice';
export const PRESET_IDS: PresetId[] = ['race', 'quali', 'strategy', 'minimal', 'practice'];

const p = (i: PanelId, x: number, y: number, w: number, h: number): PanelPlacement => ({ i, x, y, w, h });

/** Row height is 30px; a panel of h rows is h*30 + (h-1)*8 px tall. */
export const PRESETS: Record<PresetId, PanelPlacement[]> = {
  race: [
    p('timing', 0, 0, 7, 22),
    p('map', 7, 0, 5, 11),
    p('raceControl', 7, 11, 5, 11),
    p('charts', 0, 22, 4, 11),
    p('telemetry', 4, 22, 4, 11),
    p('weather', 8, 22, 4, 4),
    p('radio', 8, 26, 4, 7),
    p('wheel', 0, 33, 5, 16),
    p('undercut', 5, 33, 4, 10),
    p('battles', 5, 43, 4, 6),
    p('pits', 9, 33, 3, 16),
    p('tyres', 0, 49, 12, 13),
  ],
  quali: [
    p('timing', 0, 0, 8, 22),
    p('qualiProjection', 8, 0, 4, 22),
    p('map', 8, 22, 4, 11),
    p('raceControl', 8, 33, 4, 11),
    p('charts', 0, 22, 6, 11),
    p('telemetry', 6, 22, 6, 11),
    p('h2h', 0, 33, 6, 14),
    p('radio', 6, 33, 3, 14),
    p('weather', 9, 33, 3, 4),
    p('tyres', 9, 37, 3, 10),
    p('lapCompare', 0, 47, 12, 22),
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
  ],
  minimal: [
    p('timing', 0, 0, 8, 22),
    p('raceControl', 8, 0, 4, 14),
    p('weather', 8, 14, 4, 4),
    p('map', 8, 18, 4, 9),
  ],
};

export interface LayoutState {
  preset: PresetId | 'custom';
  placements: PanelPlacement[];
  editing: boolean;
  applyPreset(id: PresetId): void;
  setPlacements(placements: PanelPlacement[]): void;
  togglePanel(id: PanelId): void;
  /** Adds a panel at the bottom, full width, unless it is already shown. */
  showPanel(id: PanelId, h?: number): void;
  setEditing(editing: boolean): void;
}

export const useLayout = create<LayoutState>()(
  persist(
    (set, get) => ({
      preset: 'race',
      placements: PRESETS.race,
      editing: false,
      applyPreset: (id) => set({ preset: id, placements: PRESETS[id] }),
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
      name: 'f1dash.layout',
      version: 1,
      partialize: (s) => ({ preset: s.preset, placements: s.placements }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<LayoutState>;
        const placements = (saved.placements ?? current.placements).filter((x) =>
          (PANEL_IDS as readonly string[]).includes(x.i),
        );
        return { ...current, ...saved, placements };
      },
    },
  ),
);
