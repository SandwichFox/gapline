// Per-device replay progress. Explicit shared timestamps and laps always take precedence.

// Before the stored state is read: what F1 Dash stored moves to Gapline's keys.
import '../ui/storage-migration';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ReplayProgress {
  t: number;
  start: number;
  end: number;
  name: string;
  updated: number;
  complete: boolean;
}
export function progressEntry(
  t: number,
  start: number,
  end: number,
  name: string,
): ReplayProgress | undefined {
  if (![t, start, end].every(Number.isFinite) || end <= start || t < start) return undefined;
  return { t: Math.min(t, end), start, end, name, updated: Date.now(), complete: t >= end - 1000 };
}
export const useReplayProgress = create<{
  entries: Record<string, ReplayProgress>;
  save(id: string, entry: ReplayProgress): void;
}>()(
  persist(
    (set) => ({
      entries: {},
      save: (id, entry) =>
        set((s) => ({
          entries: Object.fromEntries(
            Object.entries({ ...s.entries, [id]: entry })
              .sort((a, b) => b[1].updated - a[1].updated)
              .slice(0, 100),
          ),
        })),
    }),
    { name: 'gapline.replay-progress' },
  ),
);

export function resumeTime(params: URLSearchParams, saved?: ReplayProgress): number | undefined {
  const explicit = Number(params.get('t'));
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  if (params.has('lap') || params.has('restart') || saved?.complete) return undefined;
  return saved?.t;
}
