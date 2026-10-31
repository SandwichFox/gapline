// Read models derived from F1State for the UI.

import { asList, at } from './merge';
import { kindOfInfo, isQualiLike, isRaceLike, trackLocalToUtc } from './session';
import type { F1State } from './state';
import { referencePace } from './strategy/pace';
import { parseClock, parseLapTime, parseUtc } from './time';
import type { RaceControlMessage, Stint, TimedValue, TimingSector } from './types';

export type CellColor = 'purple' | 'green' | 'yellow' | 'none';
export type SegmentColor = 'purple' | 'green' | 'yellow' | 'pit' | 'none';

export interface SectorCell {
  value?: string;
  previous?: string;
  color: CellColor;
  stopped: boolean;
  segments: SegmentColor[];
}

export interface DriverRow {
  num: string;
  tla: string;
  name: string;
  team: string;
  color: string;
  headshot?: string;
  line: number;
  position?: number;
  showPosition: boolean;
  gapToLeader?: string;
  interval?: string;
  catching: boolean;
  timeDiffToFastest?: string;
  timeDiffToAhead?: string;
  lastLap: { value?: string; color: CellColor };
  bestLap: { value?: string; lap?: number; overallBest: boolean };
  sectors: SectorCell[];
  speeds: {
    i1?: string;
    i2?: string;
    fl?: string;
    st?: string;
    i1Color: CellColor;
    i2Color: CellColor;
    flColor: CellColor;
    stColor: CellColor;
  };
  tyre: { compound?: string; isNew?: boolean; age?: number; stints: number };
  pitStops: number;
  inPit: boolean;
  pitOut: boolean;
  retired: boolean;
  stopped: boolean;
  knockedOut: boolean;
  cutoff: boolean;
  laps: number;
  gridPos?: number;
  positionsGained?: number;
  qualiTimes: (string | undefined)[];
  /** Game sessions: the car the player drives. */
  player?: boolean;
}

export function teamColor(hex: string | undefined): string {
  if (!hex) return '#8a8f98';
  return hex.startsWith('#') ? hex : `#${hex}`;
}

export function cellColor(v: TimedValue | undefined): CellColor {
  if (!v?.Value) return 'none';
  if (v.OverallFastest) return 'purple';
  if (v.PersonalFastest) return 'green';
  return 'yellow';
}

export function segmentColor(status: number | undefined): SegmentColor {
  switch (status) {
    case undefined:
    case 0:
      return 'none';
    case 2051:
      return 'purple';
    case 2049:
      return 'green';
    case 2064:
      return 'pit';
    default:
      return 'yellow';
  }
}

function sectorCell(s: TimingSector | undefined): SectorCell {
  return {
    value: s?.Value || undefined,
    previous: s?.PreviousValue || undefined,
    color: cellColor(s),
    stopped: Boolean(s?.Stopped),
    segments: asList(s?.Segments).map((seg) => segmentColor(seg?.Status)),
  };
}

export function lastStint(stints: Stint[] | Record<string, Stint> | undefined): Stint | undefined {
  const list = asList(stints);
  return list[list.length - 1];
}

/**
 * An entry of the driver list that is no racing car: F1 lists the medical and safety cars of a
 * test on the race's timing as FM1, SC1 and the like, codes no driver has.
 */
export function isServiceCar(tla: string | undefined): boolean {
  return tla !== undefined && /\d/.test(tla);
}

/** All drivers in display order. */
export function selectDriverRows(state: F1State): DriverRow[] {
  const { DriverList: drivers = {}, TimingData: td, TimingAppData: tad } = state.topics;
  const lines = td?.Lines ?? {};
  const nums = new Set(
    [...Object.keys(lines), ...Object.keys(drivers)].filter(
      (k) => /^\d+$/.test(k) && !isServiceCar(drivers[k]?.Tla),
    ),
  );
  const rows: DriverRow[] = [];
  for (const num of nums) {
    const d = drivers[num] ?? {};
    const l = lines[num] ?? {};
    const app = tad?.Lines?.[num];
    const stints = asList(app?.Stints);
    const stint = stints[stints.length - 1];
    const position = l.Position ? Number(l.Position) : undefined;
    const gridPos = app?.GridPos ? Number(app.GridPos) : undefined;
    rows.push({
      num,
      tla: d.Tla ?? num,
      player: d.IsPlayer || undefined,
      name: d.FullName ?? d.BroadcastName ?? num,
      team: d.TeamName ?? '',
      color: teamColor(d.TeamColour),
      headshot: d.HeadshotUrl,
      line: l.Line ?? d.Line ?? 99,
      position,
      showPosition: l.ShowPosition ?? true,
      gapToLeader: l.GapToLeader,
      interval: l.IntervalToPositionAhead?.Value,
      catching: Boolean(l.IntervalToPositionAhead?.Catching),
      timeDiffToFastest: l.TimeDiffToFastest,
      timeDiffToAhead: l.TimeDiffToPositionAhead,
      lastLap: { value: l.LastLapTime?.Value || undefined, color: cellColor(l.LastLapTime) },
      bestLap: {
        value: l.BestLapTime?.Value || undefined,
        lap: l.BestLapTime?.Lap,
        overallBest: state.topics.TimingStats?.Lines?.[num]?.PersonalBestLapTime?.Position === 1,
      },
      sectors: [0, 1, 2].map((i) => sectorCell(at(l.Sectors, i))),
      speeds: {
        i1: l.Speeds?.I1?.Value || undefined,
        i2: l.Speeds?.I2?.Value || undefined,
        fl: l.Speeds?.FL?.Value || undefined,
        st: l.Speeds?.ST?.Value || undefined,
        i1Color: cellColor(l.Speeds?.I1),
        i2Color: cellColor(l.Speeds?.I2),
        flColor: cellColor(l.Speeds?.FL),
        stColor: cellColor(l.Speeds?.ST),
      },
      tyre: {
        compound: stint?.Compound,
        isNew: stint?.New === undefined ? undefined : stint.New === 'true',
        age: stint?.TotalLaps,
        stints: stints.length,
      },
      pitStops: l.NumberOfPitStops ?? 0,
      inPit: Boolean(l.InPit),
      pitOut: Boolean(l.PitOut),
      retired: Boolean(l.Retired),
      stopped: Boolean(l.Stopped),
      knockedOut: Boolean(l.KnockedOut),
      cutoff: Boolean(l.Cutoff),
      laps: l.NumberOfLaps ?? 0,
      gridPos: gridPos && gridPos > 0 ? gridPos : undefined,
      positionsGained: gridPos && position ? gridPos - position : undefined,
      qualiTimes: asList(l.BestLapTimes).map((b) => b?.Value || undefined),
    });
  }
  return rows.sort((a, b) => a.line - b.line || Number(a.num) - Number(b.num));
}

export interface StartingGrid {
  /** Cars that started from a grid slot, in grid order. */
  slots: DriverRow[];
  /** Cars without a grid slot: pit lane starters. */
  pitLane: DriverRow[];
}

/** The starting grid from the driver rows; undefined when the session has no grid. */
export function startingGrid(rows: DriverRow[]): StartingGrid | undefined {
  const slots = rows.filter((r) => r.gridPos).sort((a, b) => a.gridPos! - b.gridPos!);
  if (!slots.length) return undefined;
  return { slots, pitLane: rows.filter((r) => !r.gridPos) };
}

export interface SessionHeader {
  meeting?: string;
  official?: string;
  session?: string;
  kind: ReturnType<typeof kindOfInfo>;
  circuit?: string;
  country?: string;
  countryCode?: string;
  sessionStatus?: string;
  trackStatus?: string;
  trackMessage?: string;
  lap?: number;
  totalLaps?: number;
  qualiPart?: number;
  gmtOffset?: string;
}

export function selectHeader(state: F1State): SessionHeader {
  const info = state.topics.SessionInfo;
  const kind = kindOfInfo(info);
  return {
    meeting: info?.Meeting?.Name,
    official: info?.Meeting?.OfficialName,
    session: info?.Name,
    kind,
    circuit: info?.Meeting?.Circuit?.ShortName,
    country: info?.Meeting?.Country?.Name,
    countryCode: info?.Meeting?.Country?.Code,
    sessionStatus: state.topics.SessionStatus?.Status,
    trackStatus: state.topics.TrackStatus?.Status,
    trackMessage: state.topics.TrackStatus?.Message,
    lap: state.topics.LapCount?.CurrentLap,
    totalLaps: state.topics.LapCount?.TotalLaps,
    qualiPart: isQualiLike(kind) ? state.topics.TimingData?.SessionPart : undefined,
    gmtOffset: info?.GmtOffset,
  };
}

/** Remaining session time at playback time `now` (ms), extrapolating while the clock runs. */
export function selectRemaining(state: F1State, now: number): number | undefined {
  const clock = state.topics.ExtrapolatedClock;
  const remaining = parseClock(clock?.Remaining);
  if (remaining === undefined) return undefined;
  if (!clock?.Extrapolating) return remaining;
  const at = parseUtc(clock.Utc);
  if (at === undefined) return remaining;
  return Math.max(0, remaining - Math.max(0, now - at));
}

export interface SessionEnd {
  t: number;
  /**
   * clock: when the running (or stopped) session clock reaches zero; scheduled: the timetable, before
   * the session starts; laps: a race reaching its distance at the leader's current pace first.
   */
  kind: 'clock' | 'scheduled' | 'laps';
}

const OVER = new Set(['Finished', 'Finalised', 'Ends']);

/** When the session is expected to end, as seen at playback time `now`; undefined once it is over. */
export function selectSessionEnd(state: F1State, now: number): SessionEnd | undefined {
  const status = state.topics.SessionStatus?.Status;
  if (status && OVER.has(status)) return undefined;
  const info = state.topics.SessionInfo;
  const remaining = selectRemaining(state, now);
  const started = state.derived.sessionStatusLog.some((s) => s.status === 'Started');
  let end: SessionEnd | undefined;
  if (remaining !== undefined && (started || state.topics.ExtrapolatedClock?.Extrapolating)) {
    end = { t: now + remaining, kind: 'clock' };
  } else {
    const scheduled = parseUtc(trackLocalToUtc(info?.EndDate, info?.GmtOffset));
    if (scheduled !== undefined) end = { t: scheduled, kind: 'scheduled' };
  }
  if (!isRaceLike(kindOfInfo(info)) || !started) return end;

  // Races usually reach their distance long before the clock runs out.
  const total = state.topics.LapCount?.TotalLaps;
  const leader = Object.entries(state.topics.TimingData?.Lines ?? {}).find(([, l]) => l?.Position === '1');
  const laps = leader ? (state.derived.laps[leader[0]] ?? []) : [];
  const last = laps[laps.length - 1];
  const pace = referencePace(laps, 5);
  if (!total || !last || pace === undefined) return end;
  const byLaps = last.t + Math.max(0, total - last.lap) * pace;
  return end && end.t <= byLaps ? end : { t: Math.max(byLaps, now), kind: 'laps' };
}

export interface RcMessage extends RaceControlMessage {
  id: number;
  t?: number;
}

/** Race control messages, newest first. */
export function selectRaceControl(state: F1State): RcMessage[] {
  return asList(state.topics.RaceControlMessages?.Messages)
    .map((m, id) => ({ ...m, id, t: parseUtc(m.Utc) }))
    .reverse();
}

export interface RadioClip {
  id: number;
  t?: number;
  num: string;
  path: string;
}

export function selectTeamRadio(state: F1State): RadioClip[] {
  return asList(state.topics.TeamRadio?.Captures)
    .filter((c) => c?.Path && c.RacingNumber)
    .map((c, id) => ({ id, t: parseUtc(c.Utc), num: c.RacingNumber!, path: c.Path! }))
    .reverse();
}

export interface WeatherView {
  airTemp?: number;
  trackTemp?: number;
  humidity?: number;
  pressure?: number;
  rainfall: boolean;
  windSpeed?: number;
  windDirection?: number;
}

const num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

export function selectWeather(state: F1State): WeatherView | undefined {
  const w = state.topics.WeatherData;
  if (!w) return undefined;
  return {
    airTemp: num(w.AirTemp),
    trackTemp: num(w.TrackTemp),
    humidity: num(w.Humidity),
    pressure: num(w.Pressure),
    rainfall: num(w.Rainfall) === 1,
    windSpeed: num(w.WindSpeed),
    windDirection: num(w.WindDirection),
  };
}

export interface StintView {
  compound: string;
  isNew: boolean;
  startLap: number;
  endLap: number;
  /** Laps on the set before this stint started. */
  startAge: number;
}

/** Stints per driver with their lap ranges. */
export function selectStints(state: F1State): Record<string, StintView[]> {
  const out: Record<string, StintView[]> = {};
  const lines = state.topics.TimingAppData?.Lines ?? {};
  const series = state.topics.TyreStintSeries?.Stints ?? {};
  const nums = new Set([...Object.keys(lines), ...Object.keys(series)]);
  for (const num of nums) {
    const stints = asList(lines[num]?.Stints).length ? asList(lines[num]?.Stints) : asList(series[num]);
    let lap = 0;
    out[num] = stints.map((s) => {
      const startAge = s.StartLaps ?? 0;
      const laps = Math.max(0, (s.TotalLaps ?? startAge) - startAge);
      const view: StintView = {
        compound: s.Compound ?? 'UNKNOWN',
        isNew: s.New === 'true',
        startLap: lap + 1,
        endLap: lap + laps,
        startAge,
      };
      lap += laps;
      return view;
    });
  }
  return out;
}

/** Lap time in ms for every completed lap of a driver (undefined where unknown). */
export function selectLapTimes(state: F1State, num: string): { lap: number; ms?: number }[] {
  return (state.derived.laps[num] ?? []).map((l) => ({ lap: l.lap, ms: l.time }));
}

export function parseSpeed(v: string | undefined): number | undefined {
  const n = Number(v);
  return v && Number.isFinite(n) ? n : undefined;
}

export function bestLapMs(state: F1State, num: string): number | undefined {
  return parseLapTime(state.topics.TimingData?.Lines?.[num]?.BestLapTime?.Value);
}

/** Marshal sectors currently under yellow, from race control messages ('double' for double yellow). */
export function selectYellowSectors(state: F1State): Map<number, 'yellow' | 'double'> {
  const out = new Map<number, 'yellow' | 'double'>();
  for (const m of asList(state.topics.RaceControlMessages?.Messages)) {
    const flag = m?.Flag?.toUpperCase();
    if (!flag) continue;
    if (m.Scope === 'Sector' && m.Sector) {
      if (flag === 'YELLOW') out.set(m.Sector, 'yellow');
      else if (flag === 'DOUBLE YELLOW') out.set(m.Sector, 'double');
      else if (flag === 'CLEAR' || flag === 'GREEN') out.delete(m.Sector);
    } else if (m.Scope === 'Track' && (flag === 'CLEAR' || flag === 'GREEN')) {
      out.clear();
    }
  }
  return out;
}
