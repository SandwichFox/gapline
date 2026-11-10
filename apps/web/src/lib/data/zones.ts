// Where the cars may open their wings, for the track map: read from the cars' data by the server
// where it has it (DRS, to 2025), else for 2026 the Straight Mode zones and Overtake points
// published per circuit (see PUBLISHED_2026 in the core).

import { published2026, resolvePublished, type SessionInfo, type TrackZones } from '@gapline/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './api';
import type { Circuit } from './circuit';
import { useSession } from '../session/store';

/** The first season of the active aero (Straight Mode, Overtake Mode) in place of the DRS. */
const AERO_FROM = 2026;

export function useTrackZones(
  info: SessionInfo | undefined,
  circuit: Circuit | undefined,
): TrackZones | undefined {
  const mode = useSession((s) => s.mode);
  const sessionId = useSession((s) => s.session?.id);
  const game = Boolean(info?.Game);
  const year = info?.StartDate ? Number(info.StartDate.slice(0, 4)) : undefined;
  const id = mode === 'live' ? 'live' : sessionId;
  const read = useQuery({
    queryKey: ['zones', id, info?.Meeting?.Circuit?.Key],
    queryFn: () => api<{ zones: TrackZones | null }>(`/api/analysis/${id}/zones`),
    enabled: Boolean(id) && !game && Boolean(circuit),
    staleTime: mode === 'live' ? 10 * 60_000 : Infinity,
    retry: false,
  });
  return useMemo(() => {
    if (read.data?.zones) return read.data.zones;
    if (game || !circuit || !year || year < AERO_FROM) return undefined;
    const p = published2026(info?.Meeting?.Circuit?.Key, info?.Meeting?.Circuit?.ShortName);
    return p ? resolvePublished(p, circuit) : undefined;
  }, [read.data, game, circuit, year, info?.Meeting?.Circuit?.Key, info?.Meeting?.Circuit?.ShortName]);
}
