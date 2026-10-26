// Session identity and classification shared by the catalog, server and UI.

import { parseGmtOffset } from './time';
import type { SessionInfo } from './types';

export type SessionKind = 'race' | 'sprint' | 'qualifying' | 'sprint-qualifying' | 'practice' | 'unknown';

export function sessionKind(type: string | undefined, name: string | undefined): SessionKind {
  const n = (name ?? '').toLowerCase();
  const ty = (type ?? '').toLowerCase();
  if (n.includes('sprint') && (n.includes('qualifying') || n.includes('shootout')))
    return 'sprint-qualifying';
  if (n.includes('sprint')) return 'sprint';
  if (ty === 'race' || n === 'race') return 'race';
  if (ty === 'qualifying' || n.includes('qualifying')) return 'qualifying';
  if (ty === 'practice' || n.includes('practice')) return 'practice';
  return 'unknown';
}

export function kindOfInfo(info: SessionInfo | undefined): SessionKind {
  return sessionKind(info?.Type, info?.Name);
}

/** Sessions recorded from the F1 25 game (`game-<session UID>`), kept apart from F1's seasons. */
export const isGameSession = (id: string) => id.startsWith('game-');

export const isRaceLike = (k: SessionKind) => k === 'race' || k === 'sprint';
export const isQualiLike = (k: SessionKind) => k === 'qualifying' || k === 'sprint-qualifying';

export type Fidelity = 'full' | 'timing' | 'laps';
export type SourceName = 'recording' | 'f1-archive' | 'openf1' | 'jolpica';

export interface SessionMeta {
  /** F1 session key as a string, or `jolpica-<year>-<round>` for lap-by-lap sessions. */
  id: string;
  key?: number;
  year: number;
  round?: number;
  meetingKey?: number;
  meetingName: string;
  officialName?: string;
  sessionName: string;
  sessionType?: string;
  kind: SessionKind;
  circuitKey?: number;
  circuitName?: string;
  country?: string;
  countryCode?: string;
  location?: string;
  start?: string;
  end?: string;
  gmtOffset?: string;
  /** Path of the session in F1's static archive (e.g. `2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/`). */
  path?: string;
}

export interface CatalogEntry extends SessionMeta {
  sources: SourceName[];
  fidelity: Fidelity;
  /** A converted timeline is cached on disk. */
  prepared: boolean;
  /** Has ended (or is a recording) and at least one source can replay it. */
  replayable: boolean;
}

/**
 * F1 gives session times in track-local time without a zone ("2026-10-25T15:00:00") plus the
 * track's GMT offset ("-05:00:00"). Returns the instant as UTC ISO; values that already carry a
 * zone are only normalised.
 */
export function trackLocalToUtc(
  local: string | undefined,
  gmtOffset: string | undefined,
): string | undefined {
  if (!local) return undefined;
  const zoned = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(local);
  const t = Date.parse(zoned ? local : `${local}Z`);
  if (!Number.isFinite(t)) return undefined;
  return new Date(zoned ? t : t - parseGmtOffset(gmtOffset)).toISOString();
}

export function metaFromSessionInfo(info: SessionInfo): SessionMeta | undefined {
  if (info.Key === undefined) return undefined;
  const year = info.StartDate ? Number(info.StartDate.slice(0, 4)) : new Date().getUTCFullYear();
  return {
    id: String(info.Key),
    key: info.Key,
    year,
    meetingKey: info.Meeting?.Key,
    meetingName: info.Meeting?.Name ?? 'Unknown meeting',
    officialName: info.Meeting?.OfficialName,
    sessionName: info.Name ?? 'Session',
    sessionType: info.Type,
    kind: kindOfInfo(info),
    circuitKey: info.Meeting?.Circuit?.Key,
    circuitName: info.Meeting?.Circuit?.ShortName,
    country: info.Meeting?.Country?.Name,
    countryCode: info.Meeting?.Country?.Code,
    location: info.Meeting?.Location,
    start: trackLocalToUtc(info.StartDate, info.GmtOffset),
    end: trackLocalToUtc(info.EndDate, info.GmtOffset),
    gmtOffset: info.GmtOffset,
    path: info.Path,
  };
}

/** Track status codes from the TrackStatus topic. */
export const TRACK_STATUS = {
  '1': { key: 'green', label: 'Track clear' },
  '2': { key: 'yellow', label: 'Yellow flag' },
  '4': { key: 'sc', label: 'Safety car' },
  '5': { key: 'red', label: 'Red flag' },
  '6': { key: 'vsc', label: 'Virtual safety car' },
  '7': { key: 'vsc-ending', label: 'VSC ending' },
} as const;

export type TrackStatusKey = (typeof TRACK_STATUS)[keyof typeof TRACK_STATUS]['key'];

export function trackStatusKey(code: string | undefined): TrackStatusKey | undefined {
  return code && code in TRACK_STATUS ? TRACK_STATUS[code as keyof typeof TRACK_STATUS].key : undefined;
}
