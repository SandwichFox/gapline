// What is worth a notification: comparing two states of a session, the moments that matter to
// someone not watching the timing screen.

import { kindOfInfo, isRaceLike } from '../state/session';
import { selectDriverRows, selectRaceControl } from '../state/selectors';
import type { F1State } from '../state/state';
import { gapsToLeader } from '../strategy/gaps';
import { DEFAULT_FRESH_GAIN, fitDegradation, referencePace } from '../strategy/pace';
import { parsePenalty } from '../strategy/penalties';
import { observedPitLoss, currentPitLoss } from '../strategy/pitloss';
import { simulateExchange, type CarModel } from '../strategy/undercut';

export const ALERT_KINDS = [
  'red',
  'sc',
  'vsc',
  'green',
  'rain',
  'start',
  'chequered',
  'penalty',
  'investigation',
  'pit',
  'retired',
  'undercut',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Kinds about the whole session; the others concern particular cars. */
export const SESSION_ALERTS: AlertKind[] = ['red', 'sc', 'vsc', 'green', 'rain', 'start', 'chequered'];

export interface Alert {
  kind: AlertKind;
  /** When it happened (F1 clock, ms). */
  t: number;
  /** Racing numbers of the cars it concerns. */
  cars: string[];
  /** Notifications with the same tag replace each other; also used to send each alert once. */
  tag: string;
  /** Values for the message text. */
  data: Record<string, string | number>;
}

const NEUTRAL = new Set(['4', '5', '6', '7']);
const NEXT_COMPOUND: Record<string, string> = { SOFT: 'MEDIUM', MEDIUM: 'HARD', HARD: 'MEDIUM' };

/** Alerts for everything that changed between two states of the same session. */
export function detectAlerts(prev: F1State, next: F1State): Alert[] {
  const out: Alert[] = [];
  const t = next.t;
  const tla = (num: string) => next.topics.DriverList?.[num]?.Tla ?? num;
  const session = next.topics.SessionInfo?.Key ?? 0;

  // Track status.
  const was = prev.topics.TrackStatus?.Status;
  const is = next.topics.TrackStatus?.Status;
  if (is && is !== was) {
    const kind: AlertKind | undefined =
      is === '5'
        ? 'red'
        : is === '4'
          ? 'sc'
          : is === '6'
            ? 'vsc'
            : is === '1' && NEUTRAL.has(was ?? '')
              ? 'green'
              : undefined;
    if (kind) out.push({ kind, t, cars: [], tag: `track-${session}`, data: {} });
  }

  // Rain starting (not a session that was wet when first heard of).
  if (prev.topics.WeatherData?.Rainfall === '0' && next.topics.WeatherData?.Rainfall === '1')
    out.push({ kind: 'rain', t, cars: [], tag: `weather-${session}`, data: {} });

  // Session start and chequered flag, with the top three at the flag.
  const statusWas = prev.topics.SessionStatus?.Status;
  const statusIs = next.topics.SessionStatus?.Status;
  if (statusIs && statusIs !== statusWas && prev.topics.SessionStatus) {
    const part = next.topics.TimingData?.SessionPart;
    const name = next.topics.SessionInfo?.Name ?? '';
    const label = part ? `${name} Q${part}` : name;
    if (statusIs === 'Started')
      out.push({ kind: 'start', t, cars: [], tag: `session-${session}`, data: { session: label } });
    if (statusIs === 'Finished') {
      const top = selectDriverRows(next)
        .filter((r) => r.position !== undefined && r.position <= 3)
        .sort((a, b) => a.position! - b.position!)
        .map((r) => `${r.position} ${r.tla}`)
        .join(', ');
      out.push({ kind: 'chequered', t, cars: [], tag: `session-${session}`, data: { session: label, top } });
    }
  }

  // New race control messages: penalties and investigations.
  const before = new Set(selectRaceControl(prev).map((m) => m.id));
  for (const msg of [...selectRaceControl(next)].reverse()) {
    if (before.has(msg.id) || !msg.Message) continue;
    const p = parsePenalty(msg.Message);
    if (p && !p.served) {
      out.push({
        kind: 'penalty',
        t,
        cars: [p.num],
        tag: `rc-${session}-${msg.id}`,
        data: {
          tla: tla(p.num),
          penalty: p.kind === 'time' ? `${p.seconds} s` : p.kind,
          reason: p.reason ?? '',
        },
      });
    } else if (/UNDER INVESTIGATION/i.test(msg.Message)) {
      const cars = [
        ...msg.Message.matchAll(/CARS?\s+(\d+)(?:\s*\([A-Z]{3}\))?(?:\s*(?:AND|,)\s*(\d+))?/gi),
      ].flatMap((m) => [m[1], m[2]].filter((x): x is string => Boolean(x)));
      out.push({
        kind: 'investigation',
        t,
        cars,
        tag: `rc-${session}-${msg.id}`,
        data: { cars: cars.map(tla).join(', '), message: msg.Message.replace(/^FIA STEWARDS:\s*/i, '') },
      });
    }
  }

  // Pit stops and retirements.
  for (const [num, stops] of Object.entries(next.derived.pitStops)) {
    const n = prev.derived.pitStops[num]?.length ?? 0;
    if (stops.length > n) {
      const stop = stops[stops.length - 1]!;
      out.push({
        kind: 'pit',
        t,
        cars: [num],
        tag: `pit-${session}-${num}`,
        data: { tla: tla(num), lap: stop.lap },
      });
    }
  }
  for (const [num, line] of Object.entries(next.topics.TimingData?.Lines ?? {})) {
    if (line?.Retired && !prev.topics.TimingData?.Lines?.[num]?.Retired)
      out.push({
        kind: 'retired',
        t,
        cars: [num],
        tag: `retired-${session}-${num}`,
        data: { tla: tla(num) },
      });
  }

  if (isRaceLike(kindOfInfo(next.topics.SessionInfo))) out.push(...undercutAlerts(prev, next));
  return out;
}

/**
 * When a car completes a lap within 3 s behind another and stopping now would get it ahead: the
 * same model as the undercut panel, with pace and degradation measured this session.
 */
function undercutAlerts(prev: F1State, next: F1State): Alert[] {
  const done = Object.keys(next.derived.laps).filter(
    (num) => (next.derived.laps[num]?.length ?? 0) > (prev.derived.laps[num]?.length ?? 0),
  );
  if (!done.length || NEUTRAL.has(next.topics.TrackStatus?.Status ?? '')) return [];
  const rows = selectDriverRows(next).filter((r) => !r.retired && !r.inPit);
  const gaps = gapsToLeader(rows, next.derived.points);
  const pitLoss = currentPitLoss({
    observedMs: observedPitLoss(next.derived.laps, next.derived.pitStops),
    mode: 'normal',
  }).ms;
  const session = next.topics.SessionInfo?.Key ?? 0;
  const out: Alert[] = [];
  for (const num of done) {
    const i = rows.findIndex((r) => r.num === num);
    const me = rows[i];
    const ahead = rows[i - 1];
    if (!me || !ahead) continue;
    const gap = (gaps.get(me.num) ?? NaN) - (gaps.get(ahead.num) ?? NaN);
    if (!(gap > 0 && gap < 3000)) continue;
    const model = (n: string, compound?: string): CarModel | undefined => {
      const laps = next.derived.laps[n] ?? [];
      const pace = referencePace(laps);
      const deg = fitDegradation(laps);
      if (pace === undefined || !deg) return undefined;
      const fresh = NEXT_COMPOUND[compound ?? ''] ?? 'HARD';
      return {
        paceMs: pace,
        degMs: deg.slopeMs,
        freshGainMs: DEFAULT_FRESH_GAIN[fresh] ?? 1000,
        freshDegMs: 40,
        warmupMs: 300,
      };
    };
    const a = model(me.num, me.tyre.compound);
    const d = model(ahead.num, ahead.tyre.compound);
    if (!a || !d) continue;
    const ex = simulateExchange({
      attacker: a,
      defender: d,
      gapMs: gap,
      pitLossMs: pitLoss,
      k: 1,
      kind: 'undercut',
    });
    if (ex.verdict !== 'yes') continue;
    out.push({
      kind: 'undercut',
      t: next.t,
      cars: [me.num, ahead.num],
      // Once per pair and stint of the attacker.
      tag: `undercut-${session}-${me.num}-${ahead.num}-${me.tyre.stints}`,
      data: {
        tla: me.tla,
        rival: ahead.tla,
        margin: (ex.marginMs / 1000).toFixed(1),
        gap: (gap / 1000).toFixed(1),
      },
    });
  }
  return out;
}
