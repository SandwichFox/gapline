import { keepPreviousData, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import type {
  CarSample,
  CatalogResponse,
  LiveStatus,
  MeetingLongRuns,
  PitStopsResponse,
  PosSample,
  PrepareStatus,
  RadioTranscriptsResponse,
  ResultsResponse,
  RoundWeather,
  ScheduleResponse,
  SeasonResponse,
  SessionLaps,
  SessionMeta,
  SessionPreview,
  SessionSummary,
  StandingsResponse,
  TokenStatus,
} from '@gapline/core';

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

export const catalogQuery = (year: number) =>
  queryOptions({
    queryKey: ['catalog', year],
    queryFn: () => api<CatalogResponse>(`/api/catalog?year=${year}`),
  });

export function useCatalog(year: number) {
  return useQuery(catalogQuery(year));
}

export function useReplayStatus(id: string) {
  return useQuery({
    queryKey: ['replay', id],
    queryFn: () => api<PrepareStatus>(`/api/replays/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    // Poll while a download is running.
    refetchInterval: (q) =>
      q.state.data?.state === 'preparing' || q.state.data?.state === 'missing' ? 1000 : false,
    staleTime: 0,
  });
}

export function prepareReplay(id: string): Promise<PrepareStatus> {
  return api<PrepareStatus>(`/api/replays/${encodeURIComponent(id)}/prepare`, { method: 'POST' });
}

/** Deletes a stored session from the server (admin only). */
export function deleteSession(id: string, adminToken: string): Promise<{ ok: true }> {
  return api<{ ok: true }>(`/api/admin/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${adminToken}` },
  });
}

/** The stored session file (gzip NDJSON), served as a download. */
export const replayDownloadUrl = (id: string) => `/api/replays/${encodeURIComponent(id)}/download`;

/** Every lap of a session as a CSV file. */
export const lapsCsvUrl = (id: string) => `/api/analysis/${encodeURIComponent(id)}/laps.csv`;

/** The telemetry of one lap as a CSV file; `session` is a replay id or `live`. */
export const telemetryCsvUrl = (session: string, driver: string, lap: number) =>
  `/api/telemetry/${encodeURIComponent(session)}/${encodeURIComponent(driver)}/${lap}/csv`;

export const scheduleQuery = (year: number) =>
  queryOptions({
    queryKey: ['schedule', year],
    queryFn: () => api<ScheduleResponse>(`/api/schedule?year=${year}`),
  });

export function useSchedule(year: number, enabled = true) {
  return useQuery({ ...scheduleQuery(year), enabled });
}

/** Forecasts for a weekend's sessions; only fetched for weekends within the forecast horizon. */
export function useRoundWeather(year: number, round: number | undefined, enabled = true) {
  return useQuery({
    queryKey: ['weather', year, round],
    queryFn: () => api<RoundWeather>(`/api/weather/${year}/${round}`),
    enabled: enabled && round !== undefined,
    staleTime: 15 * 60_000,
    retry: false,
  });
}

/** The weather now and the forecast at the live session's circuit. */
export function useLiveWeather(enabled = true) {
  return useQuery({
    queryKey: ['weather', 'live'],
    queryFn: () => api<RoundWeather>('/api/weather/live'),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: false,
  });
}

/** A season's results round by round (Jolpica). */
export const seasonQuery = (year: number) =>
  queryOptions({
    queryKey: ['season', year],
    queryFn: () => api<SeasonResponse>(`/api/season/${year}`),
    staleTime: 15 * 60_000,
  });

export function useSeason(year: number) {
  return useQuery(seasonQuery(year));
}

/** A season's pit stops race by race (Jolpica, from 2012). */
export const pitStopsQuery = (year: number) =>
  queryOptions({
    queryKey: ['pitstops', year],
    queryFn: () => api<PitStopsResponse>(`/api/pitstops/${year}`),
    staleTime: 15 * 60_000,
  });

export function usePitStops(year: number) {
  return useQuery(pitStopsQuery(year));
}

/** Driver headshots by three-letter code (OpenF1, from 2023); empty when unavailable. */
export const headshotsQuery = (year: number) =>
  queryOptions({
    queryKey: ['headshots', year],
    queryFn: () => api<Record<string, string>>(`/api/headshots/${year}`),
    enabled: year >= 2023,
    staleTime: 60 * 60_000,
    retry: false,
  });

export function useHeadshots(year: number) {
  return useQuery(headshotsQuery(year));
}

export const standingsQuery = (year: number) =>
  queryOptions({
    queryKey: ['standings', year],
    queryFn: () => api<StandingsResponse>(`/api/standings?year=${year}`),
  });

export function useStandings(year: number) {
  return useQuery(standingsQuery(year));
}

export function useResults(year: number, round: number, enabled = true) {
  return useQuery({
    queryKey: ['results', year, round],
    queryFn: () => api<ResultsResponse>(`/api/results/${year}/${round}`),
    enabled,
  });
}

export interface ServerStatus {
  live: LiveStatus | null;
  liveSession: SessionMeta | null;
  /** The live session is on (not over yet). */
  onAir: boolean;
  token: TokenStatus;
  archive: boolean | null;
  adminEnabled: boolean;
  liveSource: string;
  /** The version, git branch and commit this server was built from (null when unknown). */
  build: { version: string | null; branch: string | null; commit: string | null };
  /** The server listens for the F1 25 game. */
  game: { enabled: boolean; receiving: boolean } | null;
  /** Public Mapbox token for the 3D track map (none: 2D only). */
  mapboxToken?: string | null;
}

export const statusQuery = queryOptions({
  queryKey: ['status'],
  queryFn: () => api<ServerStatus>('/api/status'),
});

export function useServerStatus() {
  return useQuery({ ...statusQuery, refetchInterval: 15_000 });
}

export interface LapTelemetry {
  driver: string;
  lap: number;
  start: number;
  end: number;
  timeMs?: number;
  car: CarSample[];
  pos: PosSample[];
}

/** Telemetry of one completed lap; `session` is a replay id or `live`. */
export function useLapTelemetry(
  session: string | undefined,
  driver: string | undefined,
  lap: number | undefined,
) {
  return useQuery({
    queryKey: ['lap-telemetry', session, driver, lap],
    queryFn: () => api<LapTelemetry>(`/api/telemetry/${session}/${driver}/${lap}`),
    enabled: Boolean(session && driver && lap),
    staleTime: session === 'live' ? 60_000 : Infinity,
    retry: false,
  });
}

/** Several laps' telemetry at once, for the telemetry analysis. */
export function useLapTelemetries(session: string | undefined, picks: { driver?: string; lap?: number }[]) {
  return useQueries({
    queries: picks.map((p) => ({
      queryKey: ['lap-telemetry', session, p.driver, p.lap],
      queryFn: () => api<LapTelemetry>(`/api/telemetry/${session}/${p.driver}/${p.lap}`),
      enabled: Boolean(session && p.driver && p.lap),
      staleTime: session === 'live' ? 60_000 : Infinity,
      retry: false,
    })),
  });
}

/** Every lap of a session; a 404 means the session isn't stored on the server yet. */
export function useSessionLaps(id: string | undefined) {
  return useQuery({
    queryKey: ['analysis', id],
    queryFn: () => api<SessionLaps>(`/api/analysis/${encodeURIComponent(id!)}/laps`),
    enabled: Boolean(id),
    staleTime: id === 'live' ? 30_000 : Infinity,
    retry: false,
  });
}

/** A session in one page once it is over; a 404 means it isn't stored on the server yet. */
/** A stored session at a glance before it is watched; none until it is on this server. */
export function useReplayPreview(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['replay-preview', id],
    queryFn: () =>
      api<SessionPreview & { meta: SessionMeta }>(`/api/analysis/${encodeURIComponent(id!)}/preview`),
    enabled: Boolean(id) && enabled,
    staleTime: Infinity,
    retry: false,
  });
}

export function useSessionSummary(id: string | undefined) {
  return useQuery({
    queryKey: ['summary', id],
    queryFn: () =>
      api<SessionSummary & { meta: SessionMeta }>(`/api/analysis/${encodeURIComponent(id!)}/summary`),
    enabled: Boolean(id),
    staleTime: id === 'live' ? 30_000 : Infinity,
    retry: false,
  });
}

/** Practice long runs of a meeting; polls while practice sessions are being downloaded. */
export function useMeetingLongRuns(
  meetingKey: number | undefined,
  year: number | undefined,
  polling = false,
) {
  return useQuery({
    queryKey: ['meeting-longruns', meetingKey, year],
    queryFn: () => api<MeetingLongRuns>(`/api/meetings/${meetingKey}/longruns${year ? `?year=${year}` : ''}`),
    enabled: Boolean(meetingKey),
    staleTime: 5 * 60_000,
    refetchInterval: polling ? 5000 : false,
  });
}

/**
 * Transcripts of team radio clips (most urgent first). Clips not asked about yet are requested,
 * which the server skips when they are done or waiting; while any is waiting, this checks again.
 */
export function useRadioTranscripts(paths: string[], names: string[]) {
  const asked = useRef(new Set<string>());
  return useQuery({
    queryKey: ['radio-transcripts', paths.join(',')],
    enabled: paths.length > 0,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const fresh = paths.filter((p) => !asked.current.has(p));
      if (!fresh.length)
        return api<RadioTranscriptsResponse>(`/api/radio/transcripts?paths=${paths.join(',')}`);
      for (const p of fresh) asked.current.add(p);
      return api<RadioTranscriptsResponse>('/api/radio/transcripts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ paths, names }),
      });
    },
    refetchInterval: (q) =>
      Object.values(q.state.data?.items ?? {}).some((i) => i.state === 'pending') ? 3000 : false,
  });
}
