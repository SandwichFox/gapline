// CSV exports of lap times and lap telemetry: comma separated, a dot as the decimal mark, times in
// seconds. Text from the feed (names, messages) can't turn into a spreadsheet formula.

import type { AnalysisDriver, SessionLaps } from '../protocol/api';
import type { LapTrace } from './lapcompare';

export type CsvValue = string | number | boolean | undefined | null;

/** Opens a cell as a formula in spreadsheets (and, with a tab or a return, hides one). */
const FORMULA = /^[=+\-@\t\r]/;

/** One cell: quoted when it has a comma, quote or line break; text starting like a formula gets a leading '. */
export function csvCell(value: CsvValue): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? '1' : '0';
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows as CSV text, with CRLF line ends, as RFC 4180 has them. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Milliseconds as seconds with three decimals. */
const seconds = (ms: number | undefined) => (ms === undefined ? undefined : (ms / 1000).toFixed(3));

export const LAPS_CSV_HEADER = [
  'driver',
  'number',
  'name',
  'team',
  'lap',
  'lap_time_s',
  'sector1_s',
  'sector2_s',
  'sector3_s',
  'position',
  'gap_to_leader',
  'interval',
  'compound',
  'tyre_age',
  'pit_in',
  'pit_out',
  'track_status',
] as const;

/**
 * Every lap of every driver, the order of the classification first and each driver's laps in order.
 * Gaps are as the feed gave them ("+1.234", "1 LAP"); track status is its most severe code on the lap.
 */
export function lapsCsv(data: Pick<SessionLaps, 'drivers' | 'laps'>): string {
  const known = new Set(data.drivers.map((d) => d.num));
  const others: AnalysisDriver[] = Object.keys(data.laps)
    .filter((num) => !known.has(num))
    .map((num) => ({ num, tla: '', name: '', team: '', color: '' }));
  const rows = [...data.drivers, ...others].flatMap((d) =>
    [...(data.laps[d.num] ?? [])]
      .sort((a, b) => a.lap - b.lap)
      .map((l) => [
        d.tla,
        d.num,
        d.name,
        d.team,
        l.lap,
        seconds(l.time),
        seconds(l.sectors[0]),
        seconds(l.sectors[1]),
        seconds(l.sectors[2]),
        l.position,
        l.gapToLeader,
        l.interval,
        l.compound,
        l.tyreAge,
        l.pitIn,
        l.pitOut,
        l.trackStatus,
      ]),
  );
  return toCsv(LAPS_CSV_HEADER, rows);
}

export const TRACE_CSV_HEADER = [
  'driver',
  'lap',
  'time_s',
  'distance_m',
  'speed_kmh',
  'throttle_pct',
  'brake',
  'gear',
  'rpm',
  'drs',
  'x',
  'y',
  'z',
] as const;

/** One lap's telemetry. x, y and z are the track's coordinates in tenths of a metre. */
export function traceCsv(driver: string, lap: number, trace: Pick<LapTrace, 'points'>): string {
  const rows = trace.points.map((p) => [
    driver,
    lap,
    seconds(p.t),
    Math.round(p.d * 10) / 10,
    Math.round(p.speed),
    Math.round(p.throttle),
    p.brake,
    p.gear,
    Math.round(p.rpm),
    p.drs,
    p.x,
    p.y,
    p.z,
  ]);
  return toCsv(TRACE_CSV_HEADER, rows);
}
