// A session's key moments, to jump to in a replay: in a race the passes for a place and the pit
// stops, each new fastest lap, and what race control did that changed the session (flags, safety
// cars, penalties). Built from the session's final state.

import { isRaceLike, kindOfInfo } from '../state/session';
import { sessionMessages } from './sessionrun';
import type { F1State, LapRecord } from '../state/state';
import { parsePenalty } from '../strategy/penalties';
import { formatLapTime, parseUtc } from '../state/time';

export type MomentKind =
  'overtake' | 'pit' | 'fastest' | 'retired' | 'sc' | 'vsc' | 'red' | 'penalty' | 'chequered';

export interface Moment {
  kind: MomentKind;
  /** Where to jump to (F1 clock, ms): a little before it happens, so it can be watched. */
  t: number;
  /** When all details became known; never use the earlier jump time to reveal a result. */
  knownAt?: number;
  lap?: number;
  /** The cars it is about (codes), the one it is about first: who passed, then who was passed. */
  cars: string[];
  /** The place gained, the pit stop's time and places, the lap time, the penalty and its seconds. */
  data?: Partial<Record<'place' | 'stop' | 'from' | 'to' | 'time' | 'penalty' | 'seconds', string | number>>;
}

/** How far before a pit stop or a race control message a jump lands (ms). */
const LEAD_MS = { pit: 8_000, message: 3_000 };
/** A race's opening laps, where every lap is a new fastest one: none of those. */
const OPENING_LAPS = 3;
/** Chequered flags this close together are one end (ms). */
const FLAG_BURST_MS = 5 * 60_000;

export function keyMoments(state: F1State): Moment[] {
  const race = isRaceLike(kindOfInfo(state.topics.SessionInfo));
  const code = (num: string) => state.topics.DriverList?.[num]?.Tla ?? num;
  const laps = state.derived.laps;
  const out: Moment[] = [];

  if (race) {
    // Pit stops, with the places before and after.
    const pitLaps = new Map<string, Set<number>>();
    for (const [num, stops] of Object.entries(state.derived.pitStops)) {
      pitLaps.set(num, new Set(stops.flatMap((s) => [s.lap, s.lap + 1])));
      for (const s of stops) {
        const from = (laps[num] ?? []).filter((l) => l.t <= s.inT).at(-1)?.position;
        const to = (laps[num] ?? []).find((l) => l.lap === s.lap + 1)?.position;
        out.push({
          kind: 'pit',
          t: s.inT - LEAD_MS.pit,
          knownAt: Math.max(s.outT ?? s.inT, (laps[num] ?? []).find((l) => l.lap === s.lap + 1)?.t ?? s.inT),
          lap: s.lap,
          cars: [code(num)],
          data: {
            ...(s.stopMs !== undefined ? { stop: (s.stopMs / 1000).toFixed(1) } : {}),
            ...(from !== undefined ? { from } : {}),
            ...(to !== undefined ? { to } : {}),
          },
        });
      }
    }

    // Retirements: from the last time the car crossed the line (the start, out on the first lap).
    const start = state.derived.lapStarts.find((l) => l.lap === 1)?.t;
    for (const [num, line] of Object.entries(state.topics.TimingData?.Lines ?? {})) {
      if (!line?.Retired) continue;
      const last = laps[num]?.at(-1);
      const t = last?.t ?? start;
      if (t === undefined) continue;
      out.push({
        kind: 'retired',
        t,
        knownAt: state.derived.retiredAt?.[num] ?? Math.max(state.t, t),
        lap: (last?.lap ?? 0) + 1,
        cars: [code(num)],
        ...(last?.position !== undefined ? { data: { from: last.position } } : {}),
      });
    }

    // Passes: at the line, a car now ahead of one it was behind a lap before, neither of them in
    // the pits on those laps. One that gained more than a place: the pass for the one now behind it.
    const byLap = new Map<number, Map<string, LapRecord>>();
    for (const [num, list] of Object.entries(laps))
      for (const rec of list) {
        if (rec.position === undefined) continue;
        if (!byLap.has(rec.lap)) byLap.set(rec.lap, new Map());
        byLap.get(rec.lap)!.set(num, rec);
      }
    for (const [lap, now] of byLap) {
      const before = byLap.get(lap - 1);
      if (!before) continue;
      const clean = (num: string) => !pitLaps.get(num)?.has(lap) && before.has(num);
      for (const [num, rec] of now) {
        const was = before.get(num)?.position;
        if (was === undefined || rec.position! >= was || !clean(num)) continue;
        let passed: [string, LapRecord] | undefined;
        for (const [other, o] of now) {
          if (other === num || !clean(other)) continue;
          if (before.get(other)!.position! < was && o.position! > rec.position!)
            if (!passed || o.position! < passed[1].position!) passed = [other, o];
        }
        if (!passed) continue;
        out.push({
          kind: 'overtake',
          // From the lap's start: the pass is somewhere on it.
          t: before.get(num)!.t,
          knownAt: Math.max(rec.t, passed[1].t),
          lap,
          cars: [code(num), code(passed[0])],
          data: { place: rec.position! },
        });
      }
    }
  }

  // Each new fastest lap of the session, from the start of that lap.
  const timed = Object.entries(laps)
    .flatMap(([num, list]) => list.map((rec) => ({ num, rec })))
    .filter(({ rec }) => rec.time !== undefined && !rec.pitIn && !rec.pitOut)
    .sort((a, b) => a.rec.t - b.rec.t);
  let best = Infinity;
  for (const { num, rec } of timed) {
    if (rec.time! >= best) continue;
    best = rec.time!;
    if (race && rec.lap <= OPENING_LAPS) continue;
    out.push({
      kind: 'fastest',
      t: rec.t - rec.time!,
      knownAt: rec.t,
      lap: rec.lap,
      cars: [code(num)],
      data: { time: formatLapTime(rec.time!) },
    });
  }

  // Race control: flags, safety cars, and the penalties given.
  for (const { m } of sessionMessages(state)) {
    const t = parseUtc(m.Utc);
    if (t === undefined) continue;
    const up = (m.Message ?? '').toUpperCase();
    const at = { t: t - LEAD_MS.message, knownAt: t, lap: m.Lap };
    const flag: MomentKind | undefined =
      m.Flag === 'RED'
        ? 'red'
        : m.Flag === 'CHEQUERED'
          ? 'chequered'
          : /\b(VSC|VIRTUAL SAFETY CAR) DEPLOYED\b/.test(up)
            ? 'vsc'
            : /\bSAFETY CAR DEPLOYED\b/.test(up)
              ? 'sc'
              : undefined;
    if (flag) {
      // The chequered flag is waved for each car, over a few minutes: once for those, and again
      // for each part of a qualifying.
      if (flag !== 'chequered' || !out.some((x) => x.kind === 'chequered' && at.t - x.t < FLAG_BURST_MS))
        out.push({ kind: flag, ...at, cars: [] });
      continue;
    }
    const p = parsePenalty(m.Message);
    if (p && !p.served)
      out.push({
        kind: 'penalty',
        ...at,
        cars: [code(p.num)],
        data: { penalty: p.kind, ...(p.seconds !== undefined ? { seconds: p.seconds } : {}) },
      });
  }

  return out.sort((a, b) => a.t - b.t);
}

/** Only facts already available at the viewer's cursor, optionally within a recent window. */
export function visibleMoments(moments: readonly Moment[], now: number, windowMs = Infinity): Moment[] {
  return moments.filter((m) => m.knownAt !== undefined && m.knownAt <= now && m.knownAt >= now - windowMs);
}
