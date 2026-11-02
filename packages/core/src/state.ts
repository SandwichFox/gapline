// The dashboard state: merged topics plus history the feed itself does not keep
// (per-lap records, pit stops, timing-point crossings, status logs).
// applyEvent is pure; untouched branches are shared between successive states.

import { asList, at, merge } from './merge';
import { parseLapTime } from './time';
import type {
  FeedEvent,
  LapCount,
  PitLaneTimeCollection,
  PitStopSeries,
  SessionStatus,
  Stint,
  TimingAppData,
  TimingData,
  TimingDataLine,
  Topics,
  TrackStatus,
} from './types';
import { isTopicName } from './types';

export interface LapRecord {
  lap: number;
  /** Time the lap was completed (line crossing). */
  t: number;
  time?: number;
  sectors: (number | undefined)[];
  position?: number;
  gapToLeader?: string;
  interval?: string;
  compound?: string;
  tyreAge?: number;
  pitIn?: boolean;
  pitOut?: boolean;
  /** Most severe track status code seen while the lap was driven. */
  trackStatus?: string;
}

export interface InProgressLap {
  lap: number;
  startT?: number;
  sectors: (number | undefined)[];
  pitIn?: boolean;
  pitOut?: boolean;
  /** Set when the car left the pit lane before crossing the line, so the next lap is the out-lap. */
  pendingOut?: boolean;
  trackStatus?: string;
}

export interface PitStopRecord {
  lap: number;
  inT: number;
  outT?: number;
  laneMs?: number;
  stopMs?: number;
  compoundBefore?: string;
  compoundAfter?: string;
  /** Number of stints when the car entered the pits; the next stint is the one fitted here. */
  stintsBefore?: number;
}

export interface Derived {
  laps: Record<string, LapRecord[]>;
  inProgress: Record<string, InProgressLap>;
  /** Timing-point crossing times per driver, keyed by `lap * 3 + point` (0 = S1, 1 = S2, 2 = line). */
  points: Record<string, Record<number, number>>;
  pitStops: Record<string, PitStopRecord[]>;
  /** First timing update that reported a retirement. Optional for older snapshots. */
  retiredAt?: Record<string, number>;
  trackStatusLog: { t: number; status: string; message?: string }[];
  sessionStatusLog: { t: number; status: string }[];
  lapStarts: { lap: number; t: number }[];
}

export interface F1State {
  /** Time of the last applied event. */
  t: number;
  topics: Partial<Topics>;
  derived: Derived;
}

export function createState(): F1State {
  return {
    t: 0,
    topics: {},
    derived: {
      laps: {},
      inProgress: {},
      points: {},
      pitStops: {},
      trackStatusLog: [],
      sessionStatusLog: [],
      lapStarts: [],
    },
  };
}

export const pointKey = (lap: number, point: 0 | 1 | 2) => lap * 3 + point;

const STATUS_SEVERITY: Record<string, number> = { '1': 1, '2': 2, '6': 3, '7': 3, '4': 4, '5': 5 };

export function trackStatusSeverity(code: string | undefined): number {
  return code ? (STATUS_SEVERITY[code] ?? 0) : 0;
}

function worseStatus(a: string | undefined, b: string | undefined): string | undefined {
  return trackStatusSeverity(b) > trackStatusSeverity(a) ? b : a;
}

export function applyEvents(state: F1State, events: readonly FeedEvent[]): F1State {
  let s = state;
  for (const ev of events) s = applyEvent(s, ev);
  return s;
}

export function applyEvent(state: F1State, ev: FeedEvent): F1State {
  if (!isTopicName(ev.topic)) return state;
  const topic = ev.topic;
  const prev = state.topics[topic];
  // A subscribe snapshot, or a message F1 marks as a keyframe (`_kf`), is the topic's whole state:
  // F1 sends one when it resets a topic, e.g. an empty timing table before a session.
  const whole = Boolean(ev.full) || isKeyframe(ev.data);
  const next = whole ? merge(undefined, ev.data) : merge(prev, ev.data);
  let s: F1State = {
    t: Math.max(state.t, ev.t),
    topics: { ...state.topics, [topic]: next },
    derived: state.derived,
  };

  switch (topic) {
    case 'TimingData':
      s = onTimingData(s, state.topics.TimingData, ev.data as TimingData, ev.t, whole);
      break;
    case 'TimingAppData':
      s = onTimingAppData(s, state.topics.TimingAppData, ev.data as TimingAppData);
      break;
    case 'TrackStatus':
      s = onTrackStatus(s, prev as TrackStatus | undefined, ev.t);
      break;
    case 'SessionStatus': {
      const status = (next as SessionStatus).Status;
      const log = s.derived.sessionStatusLog;
      if (status && log[log.length - 1]?.status !== status) {
        s = withDerived(s, { sessionStatusLog: [...log, { t: ev.t, status }] });
      }
      break;
    }
    case 'LapCount': {
      const lap = (next as LapCount).CurrentLap;
      const starts = s.derived.lapStarts;
      if (lap !== undefined && !starts.some((x) => x.lap === lap)) {
        s = withDerived(s, { lapStarts: [...starts, { lap, t: ev.t }] });
      }
      break;
    }
    case 'PitLaneTimeCollection':
      s = onPitLaneTimes(s, ev.data as PitLaneTimeCollection, ev.t);
      break;
    case 'PitStopSeries':
      s = onPitStopSeries(s, s.topics.PitStopSeries);
      break;
  }
  return s;
}

/** F1 marks a message that holds the topic's whole state with `_kf`. */
export function isKeyframe(data: unknown): boolean {
  return typeof data === 'object' && data !== null && (data as { _kf?: unknown })._kf === true;
}

function withDerived(s: F1State, patch: Partial<Derived>): F1State {
  return { ...s, derived: { ...s.derived, ...patch } };
}

function currentStint(state: F1State, drv: string): Stint | undefined {
  const stints = asList(state.topics.TimingAppData?.Lines?.[drv]?.Stints);
  return stints[stints.length - 1];
}

function onTimingData(
  s: F1State,
  before: TimingData | undefined,
  patch: TimingData,
  t: number,
  full: boolean,
): F1State {
  const lines = patch?.Lines;
  if (!lines) return s;
  const d = s.derived;
  let laps = d.laps;
  let inProgress = d.inProgress;
  let points = d.points;
  let pitStops = d.pitStops;
  let retiredAt = d.retiredAt ?? {};
  const trackStatus = s.topics.TrackStatus?.Status;
  // Pit lane visits before the start (reconnaissance laps), under a red flag or after the flag
  // are not pit stops.
  const sessionStatus = s.topics.SessionStatus?.Status;
  const running = !sessionStatus || sessionStatus === 'Started';

  for (const drv of Object.keys(lines)) {
    if (drv === '_kf' || drv === '_deleted') continue;
    const lp = lines[drv] as TimingDataLine;
    const prevLine = before?.Lines?.[drv];
    const line = s.topics.TimingData?.Lines?.[drv];
    if (!line) continue;
    if (line.Retired && retiredAt[drv] === undefined) retiredAt = { ...retiredAt, [drv]: t };
    if (line.Retired === false && retiredAt[drv] !== undefined) {
      retiredAt = { ...retiredAt };
      delete retiredAt[drv];
    }

    let ip: InProgressLap = inProgress[drv] ?? {
      lap: (line.NumberOfLaps ?? 0) + 1,
      sectors: [],
      trackStatus,
    };
    let driverLaps = laps[drv] ?? [];
    let driverPoints = points[drv];
    let changed = false;
    // A full snapshot tells us which sectors are done, but not when they were crossed.
    const setPoint = (lap: number, p: 0 | 1 | 2) => {
      if (!full) driverPoints = { ...driverPoints, [pointKey(lap, p)]: t };
    };

    // Sector completions.
    if (lp.Sectors) {
      for (let i = 0; i < 3; i++) {
        const value = at(lp.Sectors, i)?.Value;
        if (!value || value === at(prevLine?.Sectors, i)?.Value) continue;
        const ms = parseLapTime(value);
        if (ms === undefined) continue;
        changed = true;
        if (i === 0) {
          ip = { ...ip, sectors: [ms] };
          setPoint(ip.lap, 0);
        } else if (i === 1) {
          const sectors = ip.sectors.slice();
          sectors[1] = ms;
          ip = { ...ip, sectors };
          setPoint(ip.lap, 1);
        } else {
          const last = driverLaps[driverLaps.length - 1];
          if (ip.sectors[0] === undefined && last && last.sectors[2] === undefined) {
            // S3 arrived after the line crossing was already processed.
            const sectors = last.sectors.slice();
            sectors[2] = ms;
            driverLaps = [...driverLaps.slice(0, -1), { ...last, sectors }];
          } else {
            const sectors = ip.sectors.slice();
            sectors[2] = ms;
            ip = { ...ip, sectors };
          }
        }
      }
    }

    // Pit entry happens on the lap being driven, so flag it before a possible lap completion.
    if (running && lp.InPit === true && !prevLine?.InPit) {
      changed = true;
      ip = { ...ip, pitIn: true };
      const stops = pitStops[drv] ?? [];
      pitStops = {
        ...pitStops,
        [drv]: [
          ...stops,
          {
            lap: ip.lap,
            inT: t,
            compoundBefore: currentStint(s, drv)?.Compound,
            stintsBefore: asList(s.topics.TimingAppData?.Lines?.[drv]?.Stints).length,
          },
        ],
      };
    }

    // Lap completion.
    // The lap count first appears when lap 1 is completed; a full snapshot's count says nothing.
    const prevLaps = prevLine?.NumberOfLaps ?? (full ? undefined : 0);
    const nowLaps = line.NumberOfLaps;
    if (
      lp.NumberOfLaps !== undefined &&
      nowLaps !== undefined &&
      prevLaps !== undefined &&
      nowLaps > prevLaps
    ) {
      changed = true;
      const stint = currentStint(s, drv);
      const lapTimeChanged = lp.LastLapTime?.Value !== undefined && lp.LastLapTime.Value !== '';
      const record: LapRecord = {
        lap: nowLaps,
        t,
        time: lapTimeChanged ? parseLapTime(lp.LastLapTime?.Value) : undefined,
        sectors: ip.lap === nowLaps ? ip.sectors : [],
        position: line.Position ? Number(line.Position) : undefined,
        gapToLeader: line.GapToLeader,
        interval: line.IntervalToPositionAhead?.Value,
        compound: stint?.Compound,
        tyreAge: stint?.TotalLaps,
        pitIn: ip.pitIn || undefined,
        pitOut: ip.pitOut || undefined,
        trackStatus: worseStatus(ip.trackStatus, trackStatus),
      };
      driverLaps = [...driverLaps.filter((l) => l.lap !== nowLaps), record];
      setPoint(nowLaps, 2);
      // Crossing the line inside the pit lane, or after leaving it, makes the next lap the out-lap.
      ip = {
        lap: nowLaps + 1,
        startT: t,
        sectors: [],
        trackStatus,
        pitOut: ip.pendingOut || line.InPit || undefined,
      };
    } else if (lp.LastLapTime?.Value && lp.LastLapTime.Value !== prevLine?.LastLapTime?.Value) {
      // Lap time published after the lap count moved on.
      const last = driverLaps[driverLaps.length - 1];
      if (last && last.time === undefined) {
        changed = true;
        driverLaps = [...driverLaps.slice(0, -1), { ...last, time: parseLapTime(lp.LastLapTime.Value) }];
      }
    }

    // Pit exit.
    if (running && lp.InPit === false && prevLine?.InPit) {
      changed = true;
      const stops = pitStops[drv] ?? [];
      const last = stops[stops.length - 1];
      if (last && last.outT === undefined) {
        pitStops = { ...pitStops, [drv]: [...stops.slice(0, -1), { ...last, outT: t }] };
      }
      if (ip.pitIn) ip = { ...ip, pendingOut: true };
      else ip = { ...ip, pitOut: true, pendingOut: undefined };
    }

    if (!inProgress[drv]) changed = true;
    if (changed) {
      inProgress = { ...inProgress, [drv]: ip };
      laps = { ...laps, [drv]: driverLaps };
      if (driverPoints) points = { ...points, [drv]: driverPoints };
    }
  }

  if (
    laps === d.laps &&
    inProgress === d.inProgress &&
    points === d.points &&
    pitStops === d.pitStops &&
    retiredAt === d.retiredAt
  )
    return s;
  return withDerived(s, { laps, inProgress, points, pitStops, retiredAt });
}

function onTimingAppData(s: F1State, before: TimingAppData | undefined, patch: TimingAppData): F1State {
  const lines = patch?.Lines;
  if (!lines) return s;
  let pitStops = s.derived.pitStops;
  for (const drv of Object.keys(lines)) {
    const stops = pitStops[drv];
    const last = stops?.[stops.length - 1];
    if (!stops || !last || last.compoundAfter !== undefined) continue;
    const stints = asList(s.topics.TimingAppData?.Lines?.[drv]?.Stints);
    // The stint fitted at this stop; its compound may arrive after the stint itself.
    const index = last.stintsBefore ?? asList(before?.Lines?.[drv]?.Stints).length;
    const compound = index > 0 ? stints[index]?.Compound : undefined;
    if (compound && compound !== 'UNKNOWN') {
      pitStops = { ...pitStops, [drv]: [...stops.slice(0, -1), { ...last, compoundAfter: compound }] };
    }
  }
  return pitStops === s.derived.pitStops ? s : withDerived(s, { pitStops });
}

function onTrackStatus(s: F1State, prev: TrackStatus | undefined, t: number): F1State {
  const status = s.topics.TrackStatus?.Status;
  if (!status || status === prev?.Status) return s;
  const log = [...s.derived.trackStatusLog, { t, status, message: s.topics.TrackStatus?.Message }];
  const inProgress: Record<string, InProgressLap> = {};
  for (const [drv, ip] of Object.entries(s.derived.inProgress)) {
    inProgress[drv] = { ...ip, trackStatus: worseStatus(ip.trackStatus, status) };
  }
  return withDerived(s, { trackStatusLog: log, inProgress });
}

function onPitLaneTimes(s: F1State, patch: PitLaneTimeCollection, t: number): F1State {
  const times = patch?.PitTimes;
  if (!times) return s;
  let pitStops = s.derived.pitStops;
  for (const [drv, entry] of Object.entries(times)) {
    if (drv === '_deleted' || drv === '_kf' || !entry || typeof entry !== 'object') continue;
    const laneMs = parseLapTime(entry.Duration);
    if (laneMs === undefined) continue;
    const lap = entry.Lap ? Number(entry.Lap) : undefined;
    const stops = pitStops[drv] ?? [];
    let idx = stops.length - 1;
    if (lap !== undefined) {
      const byLap = stops.findIndex((p) => Math.abs(p.lap - lap) <= 1);
      if (byLap >= 0) idx = byLap;
    }
    const target = stops[idx];
    if (target) {
      if (target.laneMs === laneMs) continue;
      pitStops = { ...pitStops, [drv]: stops.map((p, i) => (i === idx ? { ...p, laneMs } : p)) };
    } else {
      pitStops = { ...pitStops, [drv]: [{ lap: lap ?? 0, inT: t, laneMs }] };
    }
  }
  return pitStops === s.derived.pitStops ? s : withDerived(s, { pitStops });
}

function onPitStopSeries(s: F1State, series: PitStopSeries | undefined): F1State {
  const times = series?.PitTimes;
  if (!times) return s;
  let pitStops = s.derived.pitStops;
  for (const [drv, list] of Object.entries(times)) {
    for (const item of asList(list)) {
      const stopMs = parseLapTime(item?.PitStop?.PitStopTime);
      const lap = Number(item?.PitStop?.Lap);
      if (stopMs === undefined || !Number.isFinite(lap)) continue;
      const stops = pitStops[drv] ?? [];
      const idx = stops.findIndex((p) => Math.abs(p.lap - lap) <= 1);
      if (idx < 0 || stops[idx]?.stopMs === stopMs) continue;
      pitStops = { ...pitStops, [drv]: stops.map((p, i) => (i === idx ? { ...p, stopMs } : p)) };
    }
  }
  return pitStops === s.derived.pitStops ? s : withDerived(s, { pitStops });
}
