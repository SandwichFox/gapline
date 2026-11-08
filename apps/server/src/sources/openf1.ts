// OpenF1 (api.openf1.org): historical sessions from 2023, converted into F1-native topic events.
// OpenF1 refuses unauthenticated requests while any session is live; that surfaces as
// OpenF1LockedError.

import {
  formatLapTime,
  type CarSample,
  type FeedEvent,
  type PosSample,
  type SessionMeta,
} from '@gapline/core';
import { sessionKind } from '@gapline/core';
import { RateLimiter, sleep, type DiskCache } from '../cache/disk-cache';
import { httpFetch, HttpError } from '../http';
import { STATIC_BASE } from '../radio/clips';

export const OPENF1 = 'https://api.openf1.org/v1';

export class OpenF1LockedError extends Error {
  constructor() {
    super('OpenF1 only serves authenticated users while a session is live. Try again after the session.');
  }
}

export interface OSession {
  session_key: number;
  meeting_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  gmt_offset?: string;
  circuit_key?: number;
  circuit_short_name?: string;
  country_code?: string;
  country_name?: string;
  location?: string;
  year: number;
  is_cancelled?: boolean;
}

export interface OMeeting {
  meeting_key: number;
  meeting_name: string;
  meeting_official_name?: string;
  circuit_key?: number;
  circuit_short_name?: string;
  country_code?: string;
  country_name?: string;
  location?: string;
  date_start: string;
  gmt_offset?: string;
  year: number;
}

export interface ODriver {
  driver_number: number;
  broadcast_name?: string;
  full_name?: string;
  name_acronym?: string;
  team_name?: string;
  team_colour?: string;
  first_name?: string;
  last_name?: string;
  headshot_url?: string;
  country_code?: string;
}

interface OLap {
  driver_number: number;
  lap_number: number;
  date_start: string | null;
  lap_duration: number | null;
  duration_sector_1: number | null;
  duration_sector_2: number | null;
  duration_sector_3: number | null;
  i1_speed?: number | null;
  i2_speed?: number | null;
  st_speed?: number | null;
  is_pit_out_lap?: boolean;
  segments_sector_1?: (number | null)[] | null;
  segments_sector_2?: (number | null)[] | null;
  segments_sector_3?: (number | null)[] | null;
}

interface OInterval {
  date: string;
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
}

interface OPosition {
  date: string;
  driver_number: number;
  position: number;
}

interface ORaceControl {
  date: string;
  category?: string;
  flag?: string | null;
  scope?: string | null;
  sector?: number | null;
  message?: string;
  lap_number?: number | null;
  driver_number?: number | null;
}

interface OStint {
  driver_number: number;
  stint_number: number;
  lap_start: number | null;
  lap_end: number | null;
  compound?: string | null;
  tyre_age_at_start?: number | null;
}

export interface OPit {
  date: string;
  driver_number: number;
  lap_number: number;
  pit_duration?: number | null;
  lane_duration?: number | null;
  stop_duration?: number | null;
}

interface OWeather {
  date: string;
  air_temperature?: number;
  humidity?: number;
  pressure?: number;
  rainfall?: number;
  track_temperature?: number;
  wind_direction?: number;
  wind_speed?: number;
}

interface ORadio {
  date: string;
  driver_number: number;
  recording_url: string;
}

interface OCar {
  date: string;
  rpm?: number;
  speed?: number;
  n_gear?: number;
  throttle?: number;
  brake?: number;
  drs?: number;
}

interface OLocation {
  date: string;
  x: number;
  y: number;
  z: number;
}

interface OResult {
  position: number | null;
  driver_number: number;
  number_of_laps?: number;
  dnf?: boolean;
  dns?: boolean;
  dsq?: boolean;
  duration?: number | (number | null)[] | null;
}

export interface OpenF1Bundle {
  session: OSession;
  meeting?: OMeeting;
  drivers: ODriver[];
  laps: OLap[];
  intervals: OInterval[];
  positions: OPosition[];
  raceControl: ORaceControl[];
  stints: OStint[];
  pits: OPit[];
  weather: OWeather[];
  radio: ORadio[];
  results: OResult[];
  car: Record<string, CarSample[]>;
  location: Record<string, PosSample[]>;
}

export type Progress = (step: string, done: number, total: number) => void;

export class OpenF1 {
  private readonly limiter: RateLimiter;

  constructor(
    private readonly cache: DiskCache,
    private readonly token?: string,
  ) {
    this.limiter = new RateLimiter(token ? 150 : 400);
  }

  /** GET with rate limiting and retries on 429/5xx. */
  async get<T>(endpoint: string, params: Record<string, string | number>): Promise<T> {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)]));
    const url = `${OPENF1}/${endpoint}?${qs}`;
    for (let attempt = 0; ; attempt++) {
      const res = await this.limiter.run(() =>
        httpFetch(url, { headers: this.token ? { authorization: `Bearer ${this.token}` } : {} }),
      );
      if (res.ok) return (await res.json()) as T;
      const body = await res.text().catch(() => '');
      if (res.status === 401 && /live f1 session/i.test(body)) throw new OpenF1LockedError();
      if (res.status === 404) return [] as T; // OpenF1 answers "no results" with 404
      if ((res.status === 429 || res.status >= 500) && attempt < 5) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt);
        continue;
      }
      throw new HttpError(res.status, url, body.slice(0, 200));
    }
  }

  sessions(year: number): Promise<OSession[]> {
    const current = year >= new Date().getUTCFullYear();
    return this.cache.wrap(`openf1:sessions:${year}`, current ? 3600_000 : 7 * 86400_000, () =>
      this.get<OSession[]>('sessions', { year }),
    );
  }

  meetings(year: number): Promise<OMeeting[]> {
    const current = year >= new Date().getUTCFullYear();
    return this.cache.wrap(`openf1:meetings:${year}`, current ? 3600_000 : 7 * 86400_000, () =>
      this.get<OMeeting[]>('meetings', { year }),
    );
  }

  /** A session's pit stops, with pit lane and (from 2025) stationary times. */
  pits(key: number, maxAgeMs = 30 * 86400_000): Promise<OPit[]> {
    return this.cache.wrap(`openf1:pit:${key}`, maxAgeMs, () =>
      this.get<OPit[]>('pit', { session_key: key }),
    );
  }

  /** A session's drivers, with their headshots. */
  drivers(key: number): Promise<ODriver[]> {
    return this.cache.wrap(`openf1:drivers:${key}`, 7 * 86400_000, () =>
      this.get<ODriver[]>('drivers', { session_key: key }),
    );
  }

  async fetchSession(key: number, opts: { telemetry: boolean; progress?: Progress }): Promise<OpenF1Bundle> {
    const p = opts.progress ?? (() => {});
    const q = { session_key: key };
    const sessions = await this.get<OSession[]>('sessions', q);
    const session = sessions[0];
    if (!session) throw new Error(`OpenF1 has no session ${key}`);
    const race =
      sessionKind(session.session_type, session.session_name) === 'race' ||
      sessionKind(session.session_type, session.session_name) === 'sprint';
    const basic: [string, keyof OpenF1Bundle][] = [
      ['drivers', 'drivers'],
      ['laps', 'laps'],
      ['position', 'positions'],
      ['race_control', 'raceControl'],
      ['stints', 'stints'],
      ['pit', 'pits'],
      ['weather', 'weather'],
      ['team_radio', 'radio'],
      ['session_result', 'results'],
      ...(race ? ([['intervals', 'intervals']] as [string, keyof OpenF1Bundle][]) : []),
    ];
    const bundle = {
      session,
      intervals: [],
      car: {},
      location: {},
    } as unknown as OpenF1Bundle;
    const meetings = await this.get<OMeeting[]>('meetings', { meeting_key: session.meeting_key });
    bundle.meeting = meetings[0];
    const total = basic.length + 2;
    let done = 1;
    p('timing', done, total);
    for (const [endpoint, field] of basic) {
      (bundle as unknown as Record<string, unknown>)[field] = await this.get(endpoint, q);
      p('timing', ++done, total);
    }

    if (opts.telemetry) {
      const nums = bundle.drivers.map((d) => d.driver_number);
      let i = 0;
      for (const num of nums) {
        p('telemetry', i++, nums.length);
        bundle.car[num] = toCarSamples(await this.getChunked<OCar>('car_data', session, num));
        bundle.location[num] = toPosSamples(await this.getChunked<OLocation>('location', session, num));
      }
      p('telemetry', nums.length, nums.length);
    }
    return bundle;
  }

  /** Telemetry for one driver; falls back to time windows if the whole session is refused. */
  private async getChunked<T>(endpoint: string, s: OSession, num: number): Promise<T[]> {
    try {
      return await this.get<T[]>(endpoint, { session_key: s.session_key, driver_number: num });
    } catch (err) {
      if (err instanceof OpenF1LockedError) throw err;
      const start = Date.parse(s.date_start) - 30 * 60_000;
      const end = Date.parse(s.date_end) + 30 * 60_000;
      const out: T[] = [];
      for (let a = start; a < end; a += 20 * 60_000) {
        const b = Math.min(end, a + 20 * 60_000);
        const qs = `session_key=${s.session_key}&driver_number=${num}&date>=${new Date(a).toISOString()}&date<${new Date(b).toISOString()}`;
        const res = await this.limiter.run(() => httpFetch(`${OPENF1}/${endpoint}?${qs}`));
        if (res.ok) out.push(...((await res.json()) as T[]));
      }
      return out;
    }
  }
}

function toCarSamples(rows: OCar[]): CarSample[] {
  return rows
    .map((r): CarSample => [
      Date.parse(r.date),
      r.rpm ?? 0,
      r.speed ?? 0,
      r.n_gear ?? 0,
      r.throttle ?? 0,
      r.brake ?? 0,
      r.drs ?? 0,
    ])
    .filter((s) => Number.isFinite(s[0]))
    .sort((a, b) => a[0] - b[0]);
}

function toPosSamples(rows: OLocation[]): PosSample[] {
  return rows
    .map((r): PosSample => [Date.parse(r.date), r.x, r.y, r.z])
    .filter((s) => Number.isFinite(s[0]) && !(s[1] === 0 && s[2] === 0))
    .sort((a, b) => a[0] - b[0]);
}

const fmtGap = (v: number | string | null | undefined): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return `+${v.toFixed(3)}`;
  const laps = /(\d+)\s*LAP/i.exec(v);
  return laps ? `${laps[1]}L` : v;
};

const segs = (s: (number | null)[] | null | undefined) => (s ?? []).map((x) => ({ Status: x ?? 0 }));

/** Session path in F1's static archive, recovered from a team radio URL. */
function pathFromRadio(radio: ORadio[]): string | undefined {
  for (const r of radio) {
    if (!r.recording_url.startsWith(STATIC_BASE)) continue;
    const rel = r.recording_url.slice(STATIC_BASE.length);
    const i = rel.indexOf('TeamRadio/');
    if (i > 0) return rel.slice(0, i);
  }
  return undefined;
}

export function openf1Meta(s: OSession, m?: OMeeting): SessionMeta {
  return {
    id: String(s.session_key),
    key: s.session_key,
    year: s.year,
    meetingKey: s.meeting_key,
    meetingName: m?.meeting_name ?? `${s.country_name ?? ''} ${s.location ?? ''}`.trim(),
    officialName: m?.meeting_official_name,
    sessionName: s.session_name,
    sessionType: s.session_type,
    kind: sessionKind(s.session_type, s.session_name),
    circuitKey: s.circuit_key,
    circuitName: s.circuit_short_name,
    country: s.country_name,
    countryCode: s.country_code,
    location: s.location,
    start: s.date_start,
    end: s.date_end,
    gmtOffset: s.gmt_offset,
  };
}

/** Converts an OpenF1 bundle into timeline events in the live feed's topic format. */
export function openf1Events(b: OpenF1Bundle): { meta: SessionMeta; events: FeedEvent[] } {
  const s = b.session;
  const meta = openf1Meta(s, b.meeting);
  const kind = meta.kind;
  const race = kind === 'race' || kind === 'sprint';
  const t0 = Date.parse(s.date_start);
  const tEnd = Date.parse(s.date_end);
  const path = pathFromRadio(b.radio);
  if (path) meta.path = path;
  const events: FeedEvent[] = [];
  const at = (t: number, topic: FeedEvent['topic'], data: unknown, full = false) => {
    if (Number.isFinite(t)) events.push(full ? { t, topic, data, full } : { t, topic, data });
  };
  const lines = (num: number | string, patch: Record<string, unknown>) => ({
    Lines: { [String(num)]: patch },
  });

  // Race start: lap 2 begins one lap-1 duration after the start.
  const lapsBy = new Map<number, OLap[]>();
  for (const l of b.laps)
    (lapsBy.get(l.driver_number) ?? lapsBy.set(l.driver_number, []).get(l.driver_number)!).push(l);
  for (const list of lapsBy.values()) list.sort((a, c) => a.lap_number - c.lap_number);
  let start = t0;
  if (race) {
    const guesses: number[] = [];
    for (const list of lapsBy.values()) {
      const l1 = list.find((l) => l.lap_number === 1);
      const l2 = list.find((l) => l.lap_number === 2);
      if (l1?.lap_duration && l2?.date_start)
        guesses.push(Date.parse(l2.date_start) - l1.lap_duration * 1000);
    }
    guesses.sort((a, c) => a - c);
    if (guesses.length) start = guesses[guesses.length >> 1]!;
  }

  // Grid / initial order from the first position records.
  const firstPos = new Map<number, number>();
  for (const p of [...b.positions].sort((a, c) => Date.parse(a.date) - Date.parse(c.date))) {
    if (!firstPos.has(p.driver_number)) firstPos.set(p.driver_number, p.position);
  }
  const drivers = [...b.drivers].sort(
    (a, c) => (firstPos.get(a.driver_number) ?? 99) - (firstPos.get(c.driver_number) ?? 99),
  );

  const pre = Math.min(t0, start) - 60_000;
  at(
    pre,
    'SessionInfo',
    {
      Meeting: {
        Key: s.meeting_key,
        Name: meta.meetingName,
        OfficialName: meta.officialName,
        Location: s.location,
        Country: { Code: s.country_code, Name: s.country_name },
        Circuit: { Key: s.circuit_key, ShortName: s.circuit_short_name },
      },
      ArchiveStatus: { Status: 'Complete' },
      Key: s.session_key,
      Type: s.session_type,
      Name: s.session_name,
      StartDate: s.date_start,
      EndDate: s.date_end,
      GmtOffset: s.gmt_offset,
      ...(path ? { Path: path } : {}),
    },
    true,
  );
  const driverList: Record<string, unknown> = {};
  const timing: Record<string, unknown> = {};
  const app: Record<string, unknown> = {};
  drivers.forEach((d, i) => {
    const num = String(d.driver_number);
    const grid = firstPos.get(d.driver_number);
    driverList[num] = {
      RacingNumber: num,
      BroadcastName: d.broadcast_name,
      FullName: d.full_name,
      Tla: d.name_acronym,
      Line: i + 1,
      TeamName: d.team_name,
      TeamColour: d.team_colour,
      FirstName: d.first_name,
      LastName: d.last_name,
      HeadshotUrl: d.headshot_url,
      CountryCode: d.country_code,
    };
    timing[num] = {
      RacingNumber: num,
      Line: grid ?? i + 1,
      Position: String(grid ?? i + 1),
      ShowPosition: true,
      NumberOfLaps: 0,
      NumberOfPitStops: 0,
      Sectors: [{ Value: '' }, { Value: '' }, { Value: '' }],
    };
    app[num] = { RacingNumber: num, GridPos: race && grid ? String(grid) : '', Stints: [] };
  });
  at(pre, 'DriverList', driverList, true);
  at(pre, 'TimingData', { Lines: timing }, true);
  at(pre, 'TimingAppData', { Lines: app }, true);
  at(pre, 'SessionStatus', { Status: 'Inactive' }, true);
  at(pre, 'TrackStatus', { Status: '1', Message: 'AllClear' }, true);
  const totalLaps = race ? Math.max(0, ...b.results.map((r) => r.number_of_laps ?? 0)) : undefined;
  if (race) at(pre, 'LapCount', { CurrentLap: 1, TotalLaps: totalLaps || undefined }, true);
  at(start, 'SessionStatus', { Status: 'Started' });
  if (kind === 'practice') {
    at(
      start,
      'ExtrapolatedClock',
      { Utc: new Date(start).toISOString(), Remaining: clock(tEnd - start), Extrapolating: true },
      true,
    );
  }

  // Timing moments: sector and lap completions, processed in time order for best-time flags.
  type Moment = { t: number; num: number; lap: OLap; kind: 0 | 1 | 2 };
  const moments: Moment[] = [];
  const lapEnd = new Map<string, number>();
  for (const [num, list] of lapsBy) {
    list.forEach((l, i) => {
      const begin = l.date_start ? Date.parse(l.date_start) : l.lap_number === 1 && race ? start : NaN;
      if (!Number.isFinite(begin)) return;
      const next = list[i + 1];
      const end = l.lap_duration
        ? begin + l.lap_duration * 1000
        : next?.date_start && next.lap_number === l.lap_number + 1
          ? Date.parse(next.date_start)
          : NaN;
      if (l.duration_sector_1) moments.push({ t: begin + l.duration_sector_1 * 1000, num, lap: l, kind: 0 });
      if (l.duration_sector_1 && l.duration_sector_2) {
        moments.push({ t: begin + (l.duration_sector_1 + l.duration_sector_2) * 1000, num, lap: l, kind: 1 });
      }
      if (Number.isFinite(end)) {
        moments.push({ t: end, num, lap: l, kind: 2 });
        lapEnd.set(`${num}:${l.lap_number}`, end);
      }
    });
  }
  moments.sort((a, c) => a.t - c.t);

  const sectorBest = [Infinity, Infinity, Infinity];
  const personalSector = new Map<number, number[]>();
  let lapBest = Infinity;
  const personalLap = new Map<number, number>();
  const bestOf = new Map<number, number>();
  let leaderLaps = 0;
  const sectorKey = ['duration_sector_1', 'duration_sector_2', 'duration_sector_3'] as const;
  const segKey = ['segments_sector_1', 'segments_sector_2', 'segments_sector_3'] as const;

  for (const m of moments) {
    const l = m.lap;
    const num = String(m.num);
    const sectors: Record<string, unknown> = {};
    const sv = l[sectorKey[m.kind]];
    if (sv) {
      const ms = Math.round(sv * 1000);
      const ps = personalSector.get(m.num) ?? [Infinity, Infinity, Infinity];
      const pf = ms < ps[m.kind]!;
      const of = ms < sectorBest[m.kind]!;
      if (pf) ps[m.kind] = ms;
      if (of) sectorBest[m.kind] = ms;
      personalSector.set(m.num, ps);
      sectors[m.kind] = {
        Value: (ms / 1000).toFixed(3),
        PersonalFastest: pf,
        OverallFastest: of,
        Segments: segs(l[segKey[m.kind]]),
      };
    }
    if (m.kind === 0) {
      sectors[1] = { Value: '', Segments: segs(l.segments_sector_2).map(() => ({ Status: 0 })) };
      sectors[2] = { Value: '', Segments: segs(l.segments_sector_3).map(() => ({ Status: 0 })) };
      at(
        m.t,
        'TimingData',
        lines(num, { Sectors: sectors, Speeds: l.i1_speed ? { I1: { Value: String(l.i1_speed) } } : {} }),
      );
      continue;
    }
    if (m.kind === 1) {
      at(
        m.t,
        'TimingData',
        lines(num, { Sectors: sectors, Speeds: l.i2_speed ? { I2: { Value: String(l.i2_speed) } } : {} }),
      );
      continue;
    }
    const patch: Record<string, unknown> = { NumberOfLaps: l.lap_number, Sectors: sectors };
    if (l.st_speed) patch.Speeds = { ST: { Value: String(l.st_speed) } };
    if (l.lap_duration) {
      const ms = Math.round(l.lap_duration * 1000);
      const pf = ms < (personalLap.get(m.num) ?? Infinity);
      const of = ms < lapBest;
      if (pf) {
        personalLap.set(m.num, ms);
        bestOf.set(m.num, ms);
        patch.BestLapTime = { Value: formatLapTime(ms), Lap: l.lap_number };
      }
      if (of) lapBest = ms;
      patch.LastLapTime = { Value: formatLapTime(ms), PersonalFastest: pf, OverallFastest: of };
    }
    at(m.t, 'TimingData', lines(num, patch));
    if (!race && patch.BestLapTime) at(m.t, 'TimingData', diffsToFastest(bestOf));
    if (race && l.lap_number > leaderLaps) {
      leaderLaps = l.lap_number;
      if (!totalLaps || l.lap_number < totalLaps) at(m.t, 'LapCount', { CurrentLap: l.lap_number + 1 });
    }
  }

  for (const p of b.positions)
    at(
      Date.parse(p.date),
      'TimingData',
      lines(p.driver_number, { Position: String(p.position), Line: p.position }),
    );

  for (const iv of b.intervals) {
    const leader = iv.gap_to_leader === 0 || (iv.gap_to_leader === null && iv.interval === null);
    at(
      Date.parse(iv.date),
      'TimingData',
      lines(iv.driver_number, {
        GapToLeader: leader ? '' : fmtGap(iv.gap_to_leader),
        IntervalToPositionAhead: { Value: leader ? '' : fmtGap(iv.interval) },
      }),
    );
  }

  // Race control, and the track status implied by it.
  const rc = [...b.raceControl].sort((a, c) => Date.parse(a.date) - Date.parse(c.date));
  const track = new TrackStatusMachine();
  rc.forEach((m, i) => {
    const t = Date.parse(m.date);
    const greenAt = track.pendingUntil();
    if (greenAt !== undefined && greenAt <= t) {
      const green = track.tick(greenAt);
      if (green) at(greenAt, 'TrackStatus', green);
    }
    at(t, 'RaceControlMessages', {
      Messages: {
        [i]: {
          Utc: m.date.slice(0, 19),
          Lap: m.lap_number ?? undefined,
          Category: m.category,
          Message: m.message,
          Flag: m.flag ?? undefined,
          Scope: m.scope ?? undefined,
          Sector: m.sector ?? undefined,
          RacingNumber: m.driver_number ? String(m.driver_number) : undefined,
        },
      },
    });
    const status = track.apply(m, t);
    if (status) at(t, 'TrackStatus', status);
  });
  const greenAt = track.pendingUntil();
  if (greenAt !== undefined) {
    const green = track.tick(greenAt);
    if (green) at(greenAt, 'TrackStatus', green);
  }

  // Pit stops.
  const pitsBy = new Map<number, OPit[]>();
  for (const p of [...b.pits].sort((a, c) => Date.parse(a.date) - Date.parse(c.date))) {
    (pitsBy.get(p.driver_number) ?? pitsBy.set(p.driver_number, []).get(p.driver_number)!).push(p);
  }
  const pitExit = new Map<string, number>();
  for (const [num, list] of pitsBy) {
    list.forEach((p, i) => {
      const entry = Date.parse(p.date);
      const lane = p.lane_duration ?? p.pit_duration;
      const exit = entry + (lane && lane < 120 ? lane * 1000 : 25_000);
      pitExit.set(`${num}:${p.lap_number + 1}`, exit);
      at(entry, 'TimingData', lines(num, { InPit: true, NumberOfPitStops: i + 1 }));
      at(exit, 'TimingData', lines(num, { InPit: false, PitOut: true }));
      if (lane) {
        at(exit, 'PitLaneTimeCollection', {
          PitTimes: {
            [num]: { RacingNumber: String(num), Duration: lane.toFixed(1), Lap: String(p.lap_number) },
          },
        });
      }
      if (p.stop_duration) {
        at(exit, 'PitStopSeries', {
          PitTimes: {
            [num]: {
              [i]: {
                Timestamp: p.date,
                PitStop: {
                  RacingNumber: String(num),
                  PitStopTime: p.stop_duration.toFixed(1),
                  PitLaneTime: lane?.toFixed(1),
                  Lap: String(p.lap_number),
                },
              },
            },
          },
        });
      }
      const next = lapEnd.get(`${num}:${p.lap_number + 1}`);
      if (next !== undefined) at(next, 'TimingData', lines(num, { PitOut: false }));
    });
  }

  // Stints, and the tyre age ticking up at each lap completion.
  const stintsBy = new Map<number, OStint[]>();
  for (const st of b.stints)
    (stintsBy.get(st.driver_number) ?? stintsBy.set(st.driver_number, []).get(st.driver_number)!).push(st);
  for (const [num, list] of stintsBy) {
    list.sort((a, c) => a.stint_number - c.stint_number);
    list.forEach((st, idx) => {
      const age = st.tyre_age_at_start ?? 0;
      const lapStart = st.lap_start ?? 1;
      const begin =
        idx === 0 ? pre : (pitExit.get(`${num}:${lapStart}`) ?? lapEnd.get(`${num}:${lapStart - 1}`) ?? pre);
      at(
        begin,
        'TimingAppData',
        lines(num, {
          Stints: {
            [idx]: {
              Compound: st.compound ?? 'UNKNOWN',
              New: age === 0 ? 'true' : 'false',
              StartLaps: age,
              TotalLaps: age,
            },
          },
        }),
      );
      for (let lap = lapStart; lap <= (st.lap_end ?? lapStart); lap++) {
        const t = lapEnd.get(`${num}:${lap}`);
        if (t !== undefined)
          at(t, 'TimingAppData', lines(num, { Stints: { [idx]: { TotalLaps: age + lap - lapStart + 1 } } }));
      }
    });
  }

  for (const w of b.weather) {
    at(Date.parse(w.date), 'WeatherData', {
      AirTemp: w.air_temperature?.toFixed(1),
      Humidity: w.humidity?.toFixed(1),
      Pressure: w.pressure?.toFixed(1),
      Rainfall: String(w.rainfall ?? 0),
      TrackTemp: w.track_temperature?.toFixed(1),
      WindDirection: String(w.wind_direction ?? ''),
      WindSpeed: w.wind_speed?.toFixed(1),
    });
  }

  [...b.radio]
    .sort((a, c) => Date.parse(a.date) - Date.parse(c.date))
    .forEach((r, i) => {
      const rel =
        path && r.recording_url.startsWith(STATIC_BASE + path)
          ? r.recording_url.slice((STATIC_BASE + path).length)
          : undefined;
      if (!rel) return;
      at(Date.parse(r.date), 'TeamRadio', {
        Captures: { [i]: { Utc: r.date, RacingNumber: String(r.driver_number), Path: rel } },
      });
    });

  // Cars that did not finish drop to the bottom, a minute after their last lap.
  b.results
    .filter((r) => r.dnf || r.dns || r.dsq)
    .forEach((r, i) => {
      const laps = lapsBy.get(r.driver_number) ?? [];
      const last = laps.length
        ? lapEnd.get(`${r.driver_number}:${laps[laps.length - 1]!.lap_number}`)
        : undefined;
      const t = r.dns ? start : (last ?? start) + 60_000;
      at(t, 'TimingData', lines(r.driver_number, { Retired: true, ShowPosition: false, Line: 90 + i }));
    });

  // Session end.
  const lastLap = moments.length ? moments[moments.length - 1]!.t : tEnd;
  const finish = race ? lastLap : tEnd;
  if (kind === 'practice')
    at(finish, 'ExtrapolatedClock', {
      Utc: new Date(finish).toISOString(),
      Remaining: '00:00:00',
      Extrapolating: false,
    });
  at(finish, 'SessionStatus', { Status: 'Finished' });
  if (kind === 'qualifying' || kind === 'sprint-qualifying') {
    const best: Record<string, unknown> = {};
    for (const r of b.results) {
      if (!Array.isArray(r.duration)) continue;
      best[r.driver_number] = {
        BestLapTimes: r.duration.map((d) => ({ Value: d ? formatLapTime(d * 1000) : '' })),
      };
    }
    at(finish, 'TimingData', { Lines: best });
  }
  at(Math.max(finish, tEnd) + 300_000, 'SessionStatus', { Status: 'Finalised' });

  // The initial full state must come before anything else (positions and weather can predate it).
  const firstDelta = Math.min(...events.filter((e) => !e.full).map((e) => e.t));
  if (firstDelta <= pre) for (const e of events) if (e.full && e.t === pre) e.t = firstDelta - 1000;
  const from = Math.min(pre, firstDelta) - 5 * 60_000;
  const to = Math.max(finish, tEnd) + 30 * 60_000;

  // Telemetry, grouped into 2-second windows across drivers. OpenF1 sometimes returns stray samples
  // from an earlier session, which are cut off here.
  addTelemetry(events, b.car, 'TelemetryCar', from, to);
  addTelemetry(events, b.location, 'TelemetryPos', from, to);

  events.sort((a, c) => a.t - c.t);
  return { meta, events };
}

function addTelemetry(
  events: FeedEvent[],
  tracks: Record<string, (CarSample | PosSample)[]>,
  topic: 'TelemetryCar' | 'TelemetryPos',
  from: number,
  to: number,
) {
  const windows = new Map<number, Record<string, (CarSample | PosSample)[]>>();
  for (const [num, samples] of Object.entries(tracks)) {
    for (const sample of samples) {
      if (sample[0] < from || sample[0] > to) continue;
      const w = Math.ceil(sample[0] / 2000) * 2000;
      const batch = windows.get(w) ?? windows.set(w, {}).get(w)!;
      (batch[num] ??= []).push(sample);
    }
  }
  for (const [t, data] of windows) events.push({ t, topic, data });
}

function diffsToFastest(best: Map<number, number>): { Lines: Record<string, unknown> } {
  const order = [...best.entries()].sort((a, c) => a[1] - c[1]);
  const fastest = order[0]?.[1] ?? 0;
  const out: Record<string, unknown> = {};
  order.forEach(([num, ms], i) => {
    out[num] = {
      TimeDiffToFastest: i === 0 ? '' : `+${((ms - fastest) / 1000).toFixed(3)}`,
      TimeDiffToPositionAhead: i === 0 ? '' : `+${((ms - order[i - 1]![1]) / 1000).toFixed(3)}`,
    };
  });
  return { Lines: out };
}

function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** After "VSC ENDING" the track goes green this long later; no message announces it. */
export const VSC_ENDING_MS = 15_000;

/** Derives the TrackStatus topic from race control messages. */
export class TrackStatusMachine {
  private sc = false;
  private vsc: false | 'deployed' | 'ending' = false;
  private vscEndingAt = 0;
  private red = false;
  private yellow = new Set<number>();
  private last = '1';

  /** Status change caused by time passing alone (a VSC that has finished ending), if any. */
  tick(t: number): { Status: string; Message: string } | undefined {
    if (this.vsc === 'ending' && t - this.vscEndingAt >= VSC_ENDING_MS) {
      this.vsc = false;
      return this.emit();
    }
    return undefined;
  }

  /** Time at which a pending VSC ending turns green, if one is pending. */
  pendingUntil(): number | undefined {
    return this.vsc === 'ending' ? this.vscEndingAt + VSC_ENDING_MS : undefined;
  }

  apply(m: ORaceControl, t = Date.parse(m.date)): { Status: string; Message: string } | undefined {
    this.tick(t);
    const text = (m.message ?? '').toUpperCase();
    const flag = (m.flag ?? '').toUpperCase();
    if (/\b(VSC|VIRTUAL SAFETY CAR) DEPLOYED\b/.test(text)) this.vsc = 'deployed';
    else if (/\b(VSC|VIRTUAL SAFETY CAR) ENDING\b/.test(text)) {
      this.vsc = 'ending';
      this.vscEndingAt = t;
    } else if (/\bSAFETY CAR DEPLOYED\b/.test(text)) this.sc = true;
    if (flag === 'RED') this.red = true;
    if ((flag === 'GREEN' || flag === 'CLEAR') && (m.scope === 'Track' || !m.scope)) {
      this.sc = false;
      this.vsc = false;
      this.red = false;
      this.yellow.clear();
    }
    if (m.scope === 'Sector' && m.sector) {
      if (flag === 'YELLOW' || flag === 'DOUBLE YELLOW') this.yellow.add(m.sector);
      if (flag === 'CLEAR' || flag === 'GREEN') this.yellow.delete(m.sector);
    }
    if (m.scope === 'Track' && (flag === 'YELLOW' || flag === 'DOUBLE YELLOW')) this.yellow.add(0);
    return this.emit();
  }

  private emit(): { Status: string; Message: string } | undefined {
    const [status, message] = this.red
      ? ['5', 'Red']
      : this.sc
        ? ['4', 'SCDeployed']
        : this.vsc === 'deployed'
          ? ['6', 'VSCDeployed']
          : this.vsc === 'ending'
            ? ['7', 'VSCEnding']
            : this.yellow.size
              ? ['2', 'Yellow']
              : ['1', 'AllClear'];
    if (status === this.last) return undefined;
    this.last = status!;
    return { Status: status!, Message: message! };
  }
}
