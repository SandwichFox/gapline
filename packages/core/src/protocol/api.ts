// Shapes of the REST API shared by server and web.

import type { AlertKind } from './alerts';
import type { CatalogEntry, SessionKind, SessionMeta, SourceName } from '../state/session';
import type { LapRecord } from '../state/state';
import type { ForecastHour } from '../state/weather';

export interface CatalogMeeting {
  key: string;
  year: number;
  round?: number;
  name: string;
  officialName?: string;
  country?: string;
  countryCode?: string;
  location?: string;
  circuit?: string;
  start?: string;
  sessions: CatalogEntry[];
}

export type SourceState = 'ok' | 'locked' | 'error' | 'unavailable';

export interface CatalogResponse {
  year: number;
  meetings: CatalogMeeting[];
  sources: { openf1: SourceState; jolpica: SourceState; archive: SourceState };
}

export interface PrepareStatus {
  id: string;
  state: 'ready' | 'preparing' | 'missing' | 'error';
  step?: string;
  done?: number;
  total?: number;
  error?: string;
  code?: string;
  /** Only a partial recording is stored; a full download may be possible. */
  partial?: boolean;
}

export const SCHEDULE_KINDS = ['practice', 'qualifying', 'sprint-qualifying', 'sprint', 'race'] as const;

export interface ScheduleSession {
  /** Name as on the official timetable ("Practice 1", "Sprint Qualifying", "Race", …). */
  name: string;
  kind: (typeof SCHEDULE_KINDS)[number];
  start: string;
}

export interface ScheduleRound {
  round: number;
  name: string;
  circuit: string;
  locality: string;
  country: string;
  /** The circuit's location, for weather forecasts. */
  lat?: number;
  lon?: number;
  /** The circuit's IANA time zone, for times at the track; none where the circuit is unknown. */
  timeZone?: string;
  /** The circuit's shape, north up, as points in a 100 × 100 box (y down); none where unknown. */
  outline?: [number, number][];
  /** The circuit's centreline as [longitude, latitude], for the schedule's map; none where unknown. */
  path?: [number, number][];
  sessions: ScheduleSession[];
}

/** Forecast for a weekend's sessions (those within the forecast horizon) and, live, the weather now. */
export interface RoundWeather {
  year: number;
  round: number;
  circuit?: string;
  locality?: string;
  lat?: number;
  lon?: number;
  timeZone?: string;
  sessions: (ScheduleSession & { forecast?: ForecastHour })[];
  current?: ForecastHour;
  /** Hourly forecast for the next hours around now (when live). */
  hourly?: ForecastHour[];
  /** When the forecast was read (ms). */
  updatedAt?: number;
}

export interface RadarFrame {
  /** Frame timestamp (ms). */
  t: number;
  /** RainViewer tile path, e.g. `/v2/radar/1731322800`. */
  path: string;
  /** `past` for observed radar, `nowcast` for short-range forecast frames. */
  kind: 'past' | 'nowcast';
}

export interface RadarPlace {
  id: string;
  name: string;
  circuit: string;
  lat: number;
  lon: number;
  timeZone?: string;
  path?: [number, number][];
}

export interface RadarResponse {
  /** When the radar manifest was generated (ms). */
  generated: number;
  /** Tile server origin, e.g. `https://tilecache.rainviewer.com`. */
  host: string;
  /** Ordered frames: past observed frames followed by nowcast frames. */
  frames: RadarFrame[];
  /** The circuit's location and outline on Earth, when requested by key or name. */
  place?: RadarPlace;
}

export interface ScheduleResponse {
  year: number;
  rounds: ScheduleRound[];
}

export interface StandingRow {
  /** Jolpica's driver or constructor id, for the driver and team pages. */
  id?: string;
  position?: number;
  positionText: string;
  points: number;
  wins: number;
  name: string;
  code?: string;
  number?: string;
  team?: string;
  /** A driver's (latest) team, by Jolpica constructor id: for its logo and the driver's photo. */
  teamId?: string;
  nationality?: string;
  color?: string;
}

export interface StandingsResponse {
  year: number;
  round?: number;
  drivers: StandingRow[];
  constructors: StandingRow[];
}

export interface ResultRow {
  position: string;
  number: string;
  code: string;
  name: string;
  team: string;
  /** Jolpica ids, for the driver and team pages. */
  driverId?: string;
  teamId?: string;
  color?: string;
  grid?: number;
  laps?: number;
  time?: string;
  status: string;
  points?: number;
  fastestLap?: string;
  fastestLapRank?: number;
  q1?: string;
  q2?: string;
  q3?: string;
}

export interface ResultsResponse {
  year: number;
  round: number;
  name: string;
  circuit: string;
  date: string;
  race: ResultRow[];
  sprint: ResultRow[];
  qualifying: ResultRow[];
}

/** Long runs from the practice sessions of one meeting, for race strategy defaults. */
export interface MeetingLongRuns {
  meetingKey: number;
  /** Practice sessions that are stored and were analysed. */
  sessions: { id: string; name: string; runs: number }[];
  /** Practice sessions of the meeting that are not stored yet. */
  missing: { id: string; name: string }[];
  byCompound: Record<string, { degMs: number; paceMs: number; runs: number; laps: number }>;
}

export interface AnalysisDriver {
  num: string;
  tla: string;
  name: string;
  team: string;
  color: string;
  /** Final (or current) position. */
  position?: number;
  /** Best lap in each qualifying part, when the timing feed provides it. */
  qualiTimes?: (string | undefined)[];
  /** Best sector times in milliseconds, when available. */
  bestSectors?: (number | undefined)[];
}

/** Every lap of a session, for the lap time and telemetry analysis. */
export interface SessionLaps {
  meta: SessionMeta;
  drivers: AnalysisDriver[];
  laps: Record<string, LapRecord[]>;
  /** Car data is stored, so laps can be compared by telemetry. */
  telemetry: boolean;
  /** Number of cars admitted to each qualifying part, as supplied by the timing feed. */
  noEntries?: number[];
}

/** finished: classified (lapped cars included); nc: running at the end but not classified. */
export type ResultOutcome = 'finished' | 'dnf' | 'dns' | 'dsq' | 'nc';

export interface SeasonResult {
  /** Classified position. */
  pos?: number;
  /** As published: "1", "R" (retired), "D" (disqualified), "W" (withdrawn), "N" (not classified)… */
  text: string;
  outcome: ResultOutcome;
  points: number;
  grid?: number;
  /** Team at this round; drivers can change teams during a season. */
  team: string;
  fastestLap?: boolean;
}

export interface SeasonEntity {
  id: string;
  name: string;
  code?: string;
  color?: string;
  /** A driver's race number (as at their latest race). */
  number?: string;
  /** As Jolpica names it: "British", "Italian"… */
  nationality?: string;
}

export interface SeasonRound {
  round: number;
  name: string;
  country?: string;
  date: string;
  /** Driver ids. */
  pole?: string;
  sprintPole?: string;
  sprintWinner?: string;
  podium: string[];
  fastestLap?: string;
  /** By driver id. */
  race: Record<string, SeasonResult>;
  sprint?: Record<string, SeasonResult>;
  /** Qualifying by driver id: the position and the last part reached (1 = out in Q1). */
  quali?: Record<string, { pos: number; reached: 1 | 2 | 3 }>;
}

/** A season's pit stops race by race, from Jolpica: time in the pit lane, entry to exit, in seconds. */
/** A stop's time standing in the box, as DHL measures it. */
export interface PitStanding {
  driver: string;
  lap?: number;
  stationary: number;
  /** DHL marked the stop as irregular. */
  irregular?: true;
  video?: { url: string; poster?: string };
}

export interface PitStopsResponse {
  year: number;
  rounds: {
    round: number;
    /** `stationary`: seconds standing in the box, from OpenF1 (2025 on). */
    stops: { driver: string; lap: number; stop: number; duration: number; stationary?: number }[];
    /**
     * DHL's times standing in the box (2018 on, in hundredths), quickest first, where DHL has the
     * race. `lap` is missing before 2019; `video` shows the race's fastest stop.
     */
    dhl?: PitStanding[];
  }[];
}

/** A season's results round by round, for the season page and the standings charts. */
export interface SeasonResponse {
  year: number;
  rounds: SeasonRound[];
  /** With the team of their latest race. */
  drivers: (SeasonEntity & { team: string })[];
  teams: SeasonEntity[];
}

/**
 * Whether the server writes team radio transcripts: not at all, not possible (the speech packages
 * are not installed), for clips someone asks for, or also for every clip of the live session.
 */
export type RadioTranscribeStatus = 'off' | 'unavailable' | 'demand' | 'live';

export type RadioTranscriptItem =
  { state: 'done'; en: string; de?: string } | { state: 'pending' } | { state: 'failed' };

export interface RadioTranscriptsResponse {
  status: RadioTranscribeStatus;
  /** By clip path (session path + capture path); clips nobody asked for are left out. */
  items: Record<string, RadioTranscriptItem>;
}

/** Where a webhook delivers: a chat service's own format, or plain JSON for automations. */
export const WEBHOOK_FORMATS = ['discord', 'slack', 'telegram', 'ntfy', 'json'] as const;
export type WebhookFormat = (typeof WEBHOOK_FORMATS)[number];

/** The notification preferences of a device or webhook. */
export interface NotifyPrefs {
  kinds: AlertKind[];
  /** Three-letter codes; empty means every driver. */
  drivers: string[];
  lang: 'en' | 'de';
  /** Broadcast delay (ms). */
  delayMs: number;
  reminders?: { kinds: (typeof SCHEDULE_KINDS)[number][]; leadMin: number };
}

/** A webhook as the API shows it: the target is shortened, since it works like a password. */
export interface WebhookView {
  id: string;
  name: string;
  format: WebhookFormat;
  /** The URL (or Telegram bot token) shortened. */
  target: string;
  /** Telegram only: the chat to post in. */
  chatId?: string;
  prefs: NotifyPrefs;
  /** The top ten at the chequered flag. */
  results: boolean;
  /** Made with the admin token: may deliver to local addresses and plain HTTP. */
  trusted: boolean;
  createdAt: number;
  lastOk?: number;
  lastError?: { at: number; message: string };
}

/** A session stored in DATA_DIR, as the admin page lists it. */
export interface StoredSessionView {
  id: string;
  year: number;
  meetingName: string;
  sessionName: string;
  kind: SessionKind;
  start?: string;
  /** `recording` for sessions recorded live, the others for downloads. */
  sources: SourceName[];
  bytes: number;
  /** When a source was last written (ms). */
  updatedAt?: number;
  /** Being recorded right now: it can't be deleted. */
  recording: boolean;
}

/** What DATA_DIR holds (GET /api/admin/storage). */
export interface AdminStorage {
  dataDir: string;
  /** Everything under DATA_DIR. */
  used: number;
  /** The disk DATA_DIR is on, when the system can tell. */
  disk: { free: number; total: number } | null;
  parts: { name: 'sessions' | 'cache' | 'game' | 'models' | 'other'; bytes: number }[];
  sessions: StoredSessionView[];
}

/** The server's own F1 TV sign-in with F1TV_EMAIL and F1TV_PASSWORD (admin page). */
export interface AutoSignInStatus {
  /** F1TV_EMAIL and F1TV_PASSWORD are set. */
  enabled: boolean;
  /** Signing in right now. */
  running: boolean;
  lastAt?: number;
  /** The last sign-in worked (ok) or why it didn't: F1 rejected the email or password, its bot protection turned it away, or it failed otherwise. */
  last?: 'ok' | 'rejected' | 'blocked' | 'failed';
  /** When the server signs in next, as far as it knows. */
  nextAt?: number;
}

/** A server setting from the environment, shown read-only; secrets only say whether they are set. */
export interface AdminSetting {
  key: string;
  value?: string;
  secret?: boolean;
  set?: boolean;
}
