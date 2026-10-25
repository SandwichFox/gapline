import { useQuery } from '@tanstack/react-query';
import type { CatalogResponse, PrepareStatus } from '@f1dash/core';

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
