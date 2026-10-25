import { useQuery } from '@tanstack/react-query';
import type {
  CatalogResponse,
  LiveStatus,
  PrepareStatus,
  ResultsResponse,
  ScheduleResponse,
  SessionMeta,
  StandingsResponse,
} from '@f1dash/core';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      message = ((await res.json()) as { error?: string }).error ?? message;
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export function useCatalog(year: number) {
  return useQuery({
    queryKey: ['catalog', year],
    queryFn: () => api<CatalogResponse>(`/api/catalog?year=${year}`),
  });
}

export function useReplayStatus(id: string) {
  return useQuery({
    queryKey: ['replay', id],
    queryFn: () => api<PrepareStatus>(`/api/replays/${encodeURIComponent(id)}`),
    // Poll while a download is running.
    refetchInterval: (q) =>
      q.state.data?.state === 'preparing' || q.state.data?.state === 'missing' ? 1000 : false,
    staleTime: 0,
  });
}

export function prepareReplay(id: string): Promise<PrepareStatus> {
  return api<PrepareStatus>(`/api/replays/${encodeURIComponent(id)}/prepare`, { method: 'POST' });
}

export function useSchedule(year: number) {
  return useQuery({
    queryKey: ['schedule', year],
    queryFn: () => api<ScheduleResponse>(`/api/schedule?year=${year}`),
  });
}

export function useStandings(year: number) {
  return useQuery({
    queryKey: ['standings', year],
    queryFn: () => api<StandingsResponse>(`/api/standings?year=${year}`),
  });
}

export function useResults(year: number, round: number) {
  return useQuery({
    queryKey: ['results', year, round],
    queryFn: () => api<ResultsResponse>(`/api/results/${year}/${round}`),
  });
}

export interface TokenStatus {
  present: boolean;
  valid: boolean;
  expiresAt?: number;
  product?: string;
  subscriptionStatus?: string;
  source?: 'env' | 'admin';
  error?: string;
}

export interface ServerStatus {
  live: LiveStatus | null;
  liveSession: SessionMeta | null;
  token: TokenStatus;
  archive: boolean | null;
  adminEnabled: boolean;
  liveSource: string;
}

export function useServerStatus() {
  return useQuery({
    queryKey: ['status'],
    queryFn: () => api<ServerStatus>('/api/status'),
    refetchInterval: 15_000,
  });
}
