// Parsing and formatting of the time strings used throughout the feed.

/** "1:23.456" | "23.456" | "1:02:03.456" → milliseconds. Empty or invalid → undefined. */
export function parseLapTime(value: string | undefined | null): number | undefined {
  if (!value) return undefined;
  const parts = value.trim().split(':');
  if (parts.length === 0 || parts.length > 3) return undefined;
  let ms = 0;
  for (const part of parts) {
    const n = Number(part);
    if (part === '' || !Number.isFinite(n)) return undefined;
    ms = ms * 60 + n;
  }
  return Math.round(ms * 1000);
}

/** Milliseconds → "1:23.456" (or "23.456" below a minute). */
export function formatLapTime(ms: number | undefined | null, digits = 3): string {
  if (ms === undefined || ms === null || !Number.isFinite(ms)) return '';
  const sign = ms < 0 ? '-' : '';
  const abs = Math.abs(ms);
  const minutes = Math.floor(abs / 60000);
  const seconds = (abs - minutes * 60000) / 1000;
  const sec = seconds.toFixed(digits);
  if (minutes === 0) return sign + sec;
  return `${sign}${minutes}:${sec.padStart(digits + 3, '0')}`;
}

/** "01:10:28" → milliseconds. */
export function parseClock(value: string | undefined | null): number | undefined {
  if (!value) return undefined;
  const parts = value.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return undefined;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * 1000;
}

/** Milliseconds → "1:10:28" / "10:28". */
export function formatClock(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || !Number.isFinite(ms)) return '';
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type Gap =
  | { kind: 'leader'; lap?: number }
  | { kind: 'time'; ms: number }
  | { kind: 'laps'; laps: number }
  | { kind: 'none' };

/** Parses GapToLeader / IntervalToPositionAhead values: "+1.234", "1L", "+2 LAPS", "LAP 23". */
export function parseGap(value: string | undefined | null): Gap {
  if (!value) return { kind: 'none' };
  const v = value.trim().toUpperCase();
  const lapOf = /^LAP\s*(\d+)$/.exec(v);
  if (lapOf) return { kind: 'leader', lap: Number(lapOf[1]) };
  const laps = /^\+?(\d+)\s*(L|LAP|LAPS)$/.exec(v);
  if (laps) return { kind: 'laps', laps: Number(laps[1]) };
  const n = Number(v.replace('+', ''));
  if (Number.isFinite(n) && v !== '') return { kind: 'time', ms: Math.round(n * 1000) };
  return { kind: 'none' };
}

/** ISO timestamps from the feed may carry 7 fractional digits; Date.parse wants at most 3. */
export function parseUtc(value: string | undefined | null): number | undefined {
  if (!value) return undefined;
  let v = value.trim().replace(/(\.\d{3})\d+/, '$1');
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(v)) v += 'Z';
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : undefined;
}

/** "-05:00:00" → offset in milliseconds. */
export function parseGmtOffset(value: string | undefined | null): number {
  if (!value) return 0;
  const m = /^([+-])?(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * ((Number(m[2]) * 60 + Number(m[3])) * 60 + Number(m[4] ?? 0)) * 1000;
}
