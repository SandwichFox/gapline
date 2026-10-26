import { parseGmtOffset } from '@f1dash/core';
import i18n from '../i18n';

export function locale(): string {
  return i18n.language === 'de' ? 'de-DE' : 'en-GB';
}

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
    return new Intl.DateTimeFormat(locale(), { ...opts, timeZone: 'UTC' }).format(
      t + parseGmtOffset(gmtOffset),
    );
  }
  return new Intl.DateTimeFormat(locale(), opts).format(t);
}

export function formatDate(
  t: number | string | undefined,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
) {
  if (t === undefined) return '';
  const d = typeof t === 'string' ? new Date(t) : new Date(t);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(locale(), opts).format(d);
}

export function formatTemp(c: number | undefined, unit: 'c' | 'f'): string {
  if (c === undefined) return '–';
  const v = unit === 'f' ? (c * 9) / 5 + 32 : c;
  return `${v.toLocaleString(locale(), { maximumFractionDigits: 1 })}°${unit === 'f' ? 'F' : 'C'}`;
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
  return n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
