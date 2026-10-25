// Transient UI state shared across panels (not persisted).

import { create } from 'zustand';

export interface UiState {
  /** Driver focused for detail panels (racing number). */
  selected?: string;
  /** Second driver for head-to-head comparisons. */
  compare?: string;
  drawerOpen: boolean;
  select(num: string | undefined): void;
  setCompare(num: string | undefined): void;
  openDrawer(num: string): void;
  closeDrawer(): void;
}

export const useUi = create<UiState>()((set) => ({
  drawerOpen: false,
  select: (selected) => set({ selected }),
  setCompare: (compare) => set({ compare }),
  openDrawer: (num) => set({ selected: num, drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),
}));
