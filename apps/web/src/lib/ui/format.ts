import { parseGmtOffset } from '@gapline/core';
import i18n from '../../i18n';
import { isLanguage, LOCALES } from '../../i18n/languages';

export function locale(): string {
  return isLanguage(i18n.language) ? LOCALES[i18n.language] : LOCALES.en;
}

// Making an Intl formatter is slow and using one is fast, and the timing formats the same few
// numbers and times on every update: each formatter is made once per language and options.
const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  const k = `${locale()} ${key}`;
  let f = formatters.get(k) as T | undefined;
  if (!f) formatters.set(k, (f = make()));
  return f;
}
const numberFormat = (opts: Intl.NumberFormatOptions) =>
  cached(`n${JSON.stringify(opts)}`, () => new Intl.NumberFormat(locale(), opts));
export const dateFormat = (opts: Intl.DateTimeFormatOptions) =>
  cached(`d${JSON.stringify(opts)}`, () => new Intl.DateTimeFormat(locale(), opts));

/** Clock time of an instant, in the viewer's zone or the track's (from SessionInfo.GmtOffset). */
export function formatTimeOfDay(
  t: number | undefined,
  zone: 'local' | 'track',
  gmtOffset?: string,
  seconds = true,
): string {
  if (t === undefined || !Number.isFinite(t)) return '';
  const opts: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    hour12: false,
  };
  if (zone === 'track' && gmtOffset) {
    return dateFormat({ ...opts, timeZone: 'UTC' }).format(t + parseGmtOffset(gmtOffset));
  }
  return dateFormat(opts).format(t);
}

export function formatDate(
  t: number | string | undefined,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
) {
  if (t === undefined) return '';
  const d = typeof t === 'string' ? new Date(t) : new Date(t);
  return Number.isNaN(d.getTime()) ? '' : dateFormat(opts).format(d);
}

export function formatTemp(c: number | undefined, unit: 'c' | 'f'): string {
  if (c === undefined) return '–';
  const v = unit === 'f' ? (c * 9) / 5 + 32 : c;
  return `${numberFormat({ maximumFractionDigits: 1 }).format(v)}°${unit === 'f' ? 'F' : 'C'}`;
}

export function formatSpeed(kmh: number | undefined, unit: 'kmh' | 'mph'): string {
  if (kmh === undefined) return '–';
  return unit === 'mph' ? `${Math.round(kmh * 0.621371)}` : `${Math.round(kmh)}`;
}

export function speedUnitLabel(unit: 'kmh' | 'mph'): string {
  return unit === 'mph' ? 'mph' : 'km/h';
}

export function formatNumber(n: number | undefined, digits = 0): string {
  if (n === undefined || !Number.isFinite(n)) return '–';
  return numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

/** "Circuit · Town · Country", each name once. */
export const place = (...parts: (string | undefined)[]) => [...new Set(parts.filter(Boolean))].join(' · ');

/** A weekend's days from its first session to its last: "06 – 08 Mar", or "31 Oct – 02 Nov". */
export function dateSpan(starts: readonly (string | undefined)[]): string {
  const known = starts.filter((x): x is string => Boolean(x));
  const first = known[0];
  const last = known.at(-1);
  if (!first || !last) return '';
  const sameMonth = formatDate(first, { month: 'short' }) === formatDate(last, { month: 'short' });
  const end = formatDate(last, { day: '2-digit', month: 'short' });
  const start = formatDate(first, sameMonth ? { day: '2-digit' } : { day: '2-digit', month: 'short' });
  return start === end ? end : `${start} – ${end}`;
}

/** A size on disk: 512 B, 3.4 MB, 1.2 GB (powers of 1000, as disks are sold). */
export function formatBytes(n: number): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;
  let i = 0;
  let v = n;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return numberFormat({
    style: 'unit',
    unit: units[i],
    unitDisplay: 'short',
    maximumFractionDigits: i === 0 || v >= 100 ? 0 : 1,
  }).format(v);
}
