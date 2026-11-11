// What helps find the good parts of a replay: how much happened on each lap (or stretch of a
// session without laps), the session's chapters to jump to, and a preview of it before watching.
// Built from the session's final state and its key moments.

import { selectDriverRows, startingGrid } from '../state/selectors';
import { isQualiLike, isRaceLike, kindOfInfo } from '../state/session';
import type { F1State } from '../state/state';
import { summarizeSession, type SummaryCar } from './summary';
import type { Moment, MomentKind } from './moments';

/** How much happened in one stretch of the session. */
export interface ExcitementBin {
  /** From and to (F1 clock, ms). */
  t: number;
  end: number;
  lap?: number;
  /** 0 (nothing) to 1 (the session's busiest stretch, or more than a busy one). */
  score: number;
  /** When the stretch is over: not to be shown before, in spoiler-free mode. */
  knownAt: number;
}

export type ChapterKind = 'start' | 'part' | 'pits' | 'sc' | 'vsc' | 'red' | 'finale' | 'end';

export interface Chapter {
  kind: ChapterKind;
  t: number;
  lap?: number;
  /** Qualifying's part (1 = Q1). */
  part?: number;
  /** Tells something not known before it happens (safety cars, flags, the stops). */
  spoiler: boolean;
}

const WEIGHT: Record<MomentKind, number> = {
  overtake: 3,
  pit: 1,
  fastest: 1,
  retired: 3,
  sc: 4,
  vsc: 3,
  red: 6,
  penalty: 2,
  chequered: 0,
};
/** Each pair of cars within this of each other at the line (s): a fight for a place. */
const CLOSE_S = 1;
const CLOSE_WEIGHT = 0.6;
/** The start is always worth watching. */
const START_BONUS = 5;
/** A stretch this busy counts as full, so a quiet session does not look busy (weighted points). */
const FULL_FLOOR = 10;
/** Sessions without laps: this many stretches. */
const BINS = 60;
/** The last laps of a race as a chapter. */
const FINALE_LAPS = 5;
/** Laps that make a pit window, and how many of the cars must stop in it. */
const PIT_WINDOW_LAPS = 5;
const PIT_WINDOW_SHARE = 0.3;

const secondsOf = (gap: string | undefined) => {
  if (!gap || /L/i.test(gap)) return undefined;
  const s = Number.parseFloat(gap.replace('+', ''));
  return Number.isFinite(s) ? s : undefined;
};

/** Pairs of cars close enough to fight, by the lap they were at the line together. */
function closeByLap(state: F1State): Map<number, number> {
  const out = new Map<number, number>();
  for (const list of Object.values(state.derived.laps))
    for (const rec of list) {
      const s = secondsOf(rec.interval);
      if (s === undefined || s > CLOSE_S || rec.position === 1 || rec.pitIn || rec.pitOut) continue;
      out.set(rec.lap, (out.get(rec.lap) ?? 0) + 1);
    }
  return out;
}

/**
 * How much happened on each lap of a race, or in each of 60 stretches of another session: passes,
 * stops, flags and fastest laps by their weight, and in a race the cars close together.
 */
export function excitement(
  state: F1State,
  moments: readonly Moment[],
  laps: readonly { lap: number; t: number }[],
  range: { start: number; end: number },
): ExcitementBin[] {
  const race = isRaceLike(kindOfInfo(state.topics.SessionInfo));
  const raw: Omit<ExcitementBin, 'score'>[] = [];
  const points: number[] = [];
  if (race && laps.length) {
    const close = closeByLap(state);
    laps.forEach((l, i) => {
      const end = laps[i + 1]?.t ?? Math.max(range.end, l.t);
      raw.push({ t: l.t, end, lap: l.lap, knownAt: end });
      points.push((close.get(l.lap) ?? 0) * CLOSE_WEIGHT + (l.lap === 1 ? START_BONUS : 0));
    });
    for (const m of moments) {
      if (m.lap === undefined) continue;
      const i = laps.findIndex((l) => l.lap === m.lap);
      if (i >= 0) points[i]! += WEIGHT[m.kind];
    }
  } else {
    const first = state.derived.sessionStatusLog.find((s) => s.status === 'Started')?.t ?? range.start;
    const span = range.end - first;
    if (span <= 0) return [];
    const size = span / BINS;
    for (let i = 0; i < BINS; i++) {
      const t = first + i * size;
      raw.push({ t, end: t + size, knownAt: t + size });
      points.push(0);
    }
    for (const m of moments) {
      const at = m.knownAt ?? m.t;
      const i = Math.floor((at - first) / size);
      if (i >= 0 && i < BINS) points[i]! += WEIGHT[m.kind];
    }
    // Laps on the limit: the session's laps within 101.5 % of the best of the session so far.
    const timed = Object.values(state.derived.laps)
      .flat()
      .filter((r) => r.time !== undefined && !r.pitIn && !r.pitOut)
      .sort((a, b) => a.t - b.t);
    let best = Infinity;
    for (const r of timed) {
      best = Math.min(best, r.time!);
      if (r.time! > best * 1.015) continue;
      const i = Math.floor((r.t - first) / size);
      if (i >= 0 && i < BINS) points[i]! += 0.5;
    }
  }
  const full = Math.max(FULL_FLOOR, ...points);
  return raw.map((b, i) => ({ ...b, score: Math.round((points[i]! / full) * 100) / 100 }));
}

/**
 * The session's chapters: the start (or qualifying's parts), each safety car and red flag, the
 * main pit window, the last laps and the flag.
 */
export function chapters(
  state: F1State,
  moments: readonly Moment[],
  markers: {
    laps: readonly { lap: number; t: number }[];
    trackStatus: readonly { t: number; status: string }[];
    sessionStatus: readonly { t: number; status: string }[];
  },
): Chapter[] {
  const kind = kindOfInfo(state.topics.SessionInfo);
  const race = isRaceLike(kind);
  const out: Chapter[] = [];
  const lapAt = (t: number) => {
    let lap: number | undefined;
    for (const l of markers.laps) if (l.t <= t) lap = l.lap;
    return lap;
  };
  const starts = markers.sessionStatus.filter((s) => s.status === 'Started');

  if (race) {
    const first = markers.laps.find((l) => l.lap === 1)?.t ?? starts[0]?.t;
    if (first !== undefined) out.push({ kind: 'start', t: first, lap: 1, spoiler: false });
  } else if (isQualiLike(kind) && starts.length > 1) {
    starts.slice(0, 3).forEach((s, i) => out.push({ kind: 'part', t: s.t, part: i + 1, spoiler: false }));
  } else if (starts[0]) {
    out.push({ kind: 'start', t: starts[0].t, spoiler: false });
  }

  // Safety cars and flags: once for each time one comes out.
  let previous: ChapterKind | undefined;
  for (const s of markers.trackStatus) {
    const k: ChapterKind | undefined =
      s.status === '4' ? 'sc' : s.status === '6' ? 'vsc' : s.status === '5' ? 'red' : undefined;
    if (s.status === '7') continue; // the virtual safety car ending: still the same phase
    if (k && k !== previous) {
      const lap = race ? lapAt(s.t) : undefined;
      out.push({ kind: k, t: s.t, ...(lap !== undefined ? { lap } : {}), spoiler: true });
    }
    previous = k;
  }

  if (race) {
    // The busiest few laps for stops, when enough of the field stops in them.
    const pits = moments.filter((m) => m.kind === 'pit' && m.lap !== undefined);
    const cars = Object.keys(state.topics.DriverList ?? {}).length || 20;
    let best: { lap: number; count: number } | undefined;
    for (const p of pits) {
      const count = pits.filter((q) => q.lap! >= p.lap! && q.lap! < p.lap! + PIT_WINDOW_LAPS).length;
      if (!best || count > best.count) best = { lap: p.lap!, count };
    }
    if (best && best.count >= Math.max(3, cars * PIT_WINDOW_SHARE)) {
      const first = pits.find((p) => p.lap === best.lap)!;
      out.push({ kind: 'pits', t: first.t, lap: best.lap, spoiler: true });
    }

    const total = state.topics.LapCount?.TotalLaps ?? markers.laps.at(-1)?.lap;
    const finale =
      total && total > FINALE_LAPS * 2
        ? markers.laps.find((l) => l.lap === total - FINALE_LAPS + 1)
        : undefined;
    if (finale) out.push({ kind: 'finale', t: finale.t, lap: finale.lap, spoiler: false });
  }

  // A race ends at its first flag; qualifying and practice at their last.
  const flags = moments.filter((m) => m.kind === 'chequered');
  const lastFlag = race ? flags[0] : flags.at(-1);
  if (lastFlag) {
    const lap = race ? lapAt(lastFlag.t) : undefined;
    out.push({ kind: 'end', t: lastFlag.t, ...(lap !== undefined ? { lap } : {}), spoiler: false });
  }

  return out.sort((a, b) => a.t - b.t);
}

/** Only what may be shown at the viewer's cursor in spoiler-free mode. */
export function visibleChapters(list: readonly Chapter[], now: number): Chapter[] {
  return list.filter((c) => !c.spoiler || c.t <= now);
}

export interface SessionPreview {
  kind: 'race' | 'quali' | 'practice';
  laps?: number;
  counts: {
    overtakes: number;
    pits: number;
    safetyCars: number;
    virtualSafetyCars: number;
    redFlags: number;
    retirements: number;
    penalties: number;
    leadChanges: number;
  };
  /** A race's excitement from 0 to 10: passes, flags and close fights for each lap. */
  rating?: number;
  /** How much happened over the session, for a small curve. */
  curve: number[];
  weather?: { air?: number; track?: number; rain: boolean };
  /** A race's first ten on the grid. */
  grid: (SummaryCar & { position: number })[];
  /** The first three (spoilers: hidden in spoiler-free mode). */
  podium: (SummaryCar & { result: string; position: number })[];
  fastest?: SummaryCar & { time: string };
}

const WET = new Set(['INTERMEDIATE', 'WET']);

/** A session at a glance before it is watched. */
export function sessionPreview(
  state: F1State,
  moments: readonly Moment[],
  curve: readonly ExcitementBin[],
): SessionPreview {
  const summary = summarizeSession(state);
  const count = (k: MomentKind) => moments.filter((m) => m.kind === k).length;
  const laps = state.topics.LapCount?.TotalLaps ?? state.topics.LapCount?.CurrentLap;

  // The lead at each line: who led after each lap.
  let leadChanges = 0;
  if (summary.kind === 'race') {
    const leaders = new Map<number, string>();
    for (const [num, list] of Object.entries(state.derived.laps))
      for (const r of list) if (r.position === 1) leaders.set(r.lap, num);
    const order = [...leaders.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    for (let i = 1; i < order.length; i++) if (order[i] !== order[i - 1]) leadChanges++;
  }

  const counts = {
    overtakes: count('overtake'),
    pits: count('pit'),
    safetyCars: count('sc'),
    virtualSafetyCars: count('vsc'),
    redFlags: count('red'),
    retirements: count('retired'),
    penalties: count('penalty'),
    leadChanges,
  };

  let rating: number | undefined;
  const raceLaps = curve.filter((b) => b.lap !== undefined).length;
  if (summary.kind === 'race' && raceLaps > 1) {
    const close = [...closeByLap(state).values()].reduce((a, b) => a + b, 0);
    const perLap =
      (3 * counts.overtakes +
        4 * counts.safetyCars +
        3 * counts.virtualSafetyCars +
        6 * counts.redFlags +
        3 * counts.retirements +
        CLOSE_WEIGHT * close) /
      raceLaps;
    const value = 10 * (1 - Math.exp(-perLap / 4)) + 0.5 * leadChanges;
    rating = Math.round(Math.min(10, Math.max(0, value)) * 10) / 10;
  }

  const w = state.topics.WeatherData;
  const num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));
  const wetTyres = Object.values(state.derived.laps).some((l) =>
    l.some((r) => r.compound && WET.has(r.compound.toUpperCase())),
  );
  const weather = w
    ? {
        ...(num(w.AirTemp) !== undefined ? { air: num(w.AirTemp) } : {}),
        ...(num(w.TrackTemp) !== undefined ? { track: num(w.TrackTemp) } : {}),
        rain: w.Rainfall === '1' || wetTyres,
      }
    : wetTyres
      ? { rain: true }
      : undefined;

  const rows = selectDriverRows(state);
  const grid =
    summary.kind === 'race'
      ? (startingGrid(rows)?.slots ?? []).slice(0, 10).map((r) => ({
          num: r.num,
          tla: r.tla,
          name: state.topics.DriverList?.[r.num]?.FullName ?? r.name,
          team: r.team,
          color: r.color,
          position: r.gridPos!,
        }))
      : [];

  const podium = summary.result
    .filter((r) => r.position !== undefined && r.position <= 3)
    .slice(0, 3)
    .map(({ num, tla, name, team, color, result, position }) => ({
      num,
      tla,
      name,
      team,
      color,
      result,
      position: position!,
    }));

  return {
    kind: summary.kind,
    ...(laps ? { laps } : {}),
    counts,
    ...(rating !== undefined ? { rating } : {}),
    curve: curve.map((b) => b.score),
    ...(weather ? { weather } : {}),
    grid,
    podium,
    ...(summary.fastest
      ? {
          fastest: {
            num: summary.fastest.num,
            tla: summary.fastest.tla,
            name: summary.fastest.name,
            team: summary.fastest.team,
            color: summary.fastest.color,
            time: summary.fastest.time,
          },
        }
      : {}),
  };
}
