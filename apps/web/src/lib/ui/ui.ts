// Transient UI state shared across panels (not persisted).

import { create } from 'zustand';

export interface UiState {
  /** Driver focused for detail panels (racing number). */
  selected?: string;
  /** True when the telemetry driver chip was dismissed, until a driver is picked again. */
  telemetryCleared?: boolean;
  /** Second driver for head-to-head comparisons. */
  compare?: string;
  drawerOpen: boolean;
  /** Driver the strategy tools are about (defaults to the selected driver). */
  strategyDriver?: string;
  pitLossMode: 'auto' | 'normal' | 'sc' | 'vsc';
  pitLossOverrideMs?: number;
  /** A request to compare laps, e.g. from the driver panel; `nonce` changes with each request. */
  lapCompare: { a?: string; b?: string; nonce: number };
  select(num: string | undefined): void;
  clearTelemetry(): void;
  setStrategy(patch: Partial<Pick<UiState, 'strategyDriver' | 'pitLossMode' | 'pitLossOverrideMs'>>): void;
  setCompare(num: string | undefined): void;
  openDrawer(num: string): void;
  closeDrawer(): void;
  requestLapCompare(a: string, b?: string): void;
}

export const useUi = create<UiState>()((set) => ({
  drawerOpen: false,
  pitLossMode: 'auto',
  lapCompare: { nonce: 0 },
  select: (selected) => set({ selected, telemetryCleared: false }),
  clearTelemetry: () => set({ selected: undefined, telemetryCleared: true }),
  setStrategy: (patch) => set(patch),
  setCompare: (compare) => set({ compare }),
  openDrawer: (num) => set({ selected: num, telemetryCleared: false, drawerOpen: true }),
  closeDrawer: () => set({ drawerOpen: false }),
  requestLapCompare: (a, b) => set((s) => ({ lapCompare: { a, b, nonce: s.lapCompare.nonce + 1 } })),
}));
