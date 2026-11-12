// Sessions put aside to watch later, per device.

import '../ui/storage-migration';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface WatchlistEntry {
  id: string;
  meeting: string;
  session: string;
  year?: number;
  country?: string;
  added: number;
}

export const useWatchlist = create<{
  entries: WatchlistEntry[];
  toggle(entry: Omit<WatchlistEntry, 'added'>): void;
  remove(id: string): void;
}>()(
  persist(
    (set) => ({
      entries: [],
      toggle: (entry) =>
        set((s) =>
          s.entries.some((e) => e.id === entry.id)
            ? { entries: s.entries.filter((e) => e.id !== entry.id) }
            : { entries: [{ ...entry, added: Date.now() }, ...s.entries].slice(0, 50) },
        ),
      remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
    }),
    { name: 'gapline.replay-watchlist' },
  ),
);
