// Transient UI state shared across panels (not persisted).

import { create } from 'zustand';

export interface UiState {
  /** Driver focused for detail panels (racing number). */
  selected?: string;
  /** Second driver for head-to-head comparisons. */
  compare?: string;
  drawerOpen: boolean;
  /** Driver the strategy tools are about (defaults to the selected driver). */
  strategyDriver?: string;
  pitLossMode: 'auto' | 'normal' | 'sc' | 'vsc';
  pitLossOverrideMs?: number;
  select(num: string | undefined): void;
  setStrategy(patch: Partial<Pick<UiState, 'strategyDriver' | 'pitLossMode' | 'pitLossOverrideMs'>>): void;
  setCompare(num: string | undefined): void;
  openDrawer(num: string): void;
  closeDrawer(): void;
}

export const useUi = create<UiState>()((set) => ({
  drawerOpen: false,
  pitLossMode: 'auto',
  select: (selected) => set({ selected }),
  setStrategy: (patch) => set(patch),
  setCompare: (compare) => set({ compare }),
  openDrawer: (num) => set({ selected: num, drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),
}));
