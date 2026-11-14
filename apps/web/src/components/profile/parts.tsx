// Pieces of the driver and team pages: headshots, the weekend-by-weekend strips under the figures,
// the finishing positions, grid to finish, and the teammate duel.

import type { ProfileRound, HeadToHead, SeasonResult } from '@gapline/core';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cachedImage, nationalityFlag, teamCar, teamLogo } from '../../lib/data/f1media';
import type { TeamFacts } from '../../lib/data/teamfacts';

/**
 * formula1.com serves headshots in several sizes; the pages want a larger one than OpenF1 links,
 * through the server's image cache.
 */
export const largeHeadshot = (url: string) => cachedImage(url.replace('/1col/', '/3col/'));

/** The first of several pictures that loads (formula1.com's for the season, then OpenF1's). */
export function Photo({
  urls,
  className,
  fallback = null,
  eager = false,
}: {
  urls: (string | undefined)[];
  className?: string;
  fallback?: ReactNode;
  /** In view as the page opens: fetched at once rather than when scrolled to. */
  eager?: boolean;
}) {
  const list = urls.filter((u): u is string => Boolean(u));
  const key = list.join(' ');
  const [failed, setFailed] = useState<{ key: string; n: number }>({ key, n: 0 });
  const n = failed.key === key ? failed.n : 0;
  const src = list[n];
  if (!src) return <>{fallback}</>;
  return (
    <img
      key={src}
      src={src}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      onError={() => setFailed({ key, n: n + 1 })}
      className={className}
      data-testid="driver-photo"
    />
  );
}

export function Headshot({
  urls,
  name,
  color,
  className = 'size-12',
  style,
}: {
  urls: (string | undefined)[];
  name: string;
  color?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(-2)
    .join('');
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-bold text-white ${className}`}
      style={{ background: `color-mix(in srgb, ${color ?? 'var(--ink-3)'} 55%, #000)`, ...style }}
    >
      <Photo
        urls={urls}
        className="size-full object-cover object-top"
        fallback={<span aria-hidden>{initials}</span>}
      />
    </span>
  );
}

/** A driver's name as formula1.com sets it: the first name small, the family name large. */
export function SplitName({ name, className = 'text-xl' }: { name: string; className?: string }) {
  const [first, ...rest] = name.split(' ');
  return (
    <span className="leading-tight">
      {rest.length ? <span className="block text-sm">{first}</span> : null}
      <span className={`block font-display font-extrabold uppercase ${className}`}>
        {rest.length ? rest.join(' ') : first}
      </span>
    </span>
  );
}

export type StripKind = 'wins' | 'podiums' | 'points' | 'poles';

const out = (r?: SeasonResult) => r?.outcome === 'dnf' || r?.outcome === 'dsq';

/** One mark per weekend under a figure: Grand Prix, sprint, retirement, or still to come. */
export function RoundStrip({
  rounds,
  kind,
  color,
}: {
  rounds: ProfileRound[];
  kind: StripKind;
  color: string;
}) {
  const max = Math.max(1, ...rounds.map((r) => (r.race?.points ?? 0) + (r.sprint?.points ?? 0)));
  const hit = (r?: SeasonResult) =>
    kind === 'wins' ? r?.pos === 1 : kind === 'podiums' ? (r?.pos ?? 99) <= 3 : (r?.points ?? 0) > 0;
  return (
    <div className="mt-3 flex h-8 items-end gap-[2px]" aria-hidden>
      {rounds.map((r) => {
        let style: CSSProperties;
        if (r.upcoming) style = { height: 3, border: '1px solid var(--border)' };
        else if (kind === 'poles')
          style = r.pole
            ? { height: '100%', background: color }
            : { height: 2, background: 'var(--surface-3)' };
        else if (kind === 'points') {
          const total = (r.race?.points ?? 0) + (r.sprint?.points ?? 0);
          style = total
            ? {
                height: `${Math.max(12, (total / max) * 100)}%`,
                background: r.race?.points ? color : 'transparent',
                border: r.race?.points ? undefined : `1.5px solid ${color}`,
              }
            : out(r.race)
              ? { height: 4, background: 'var(--s-critical)' }
              : { height: 2, background: 'var(--surface-3)' };
        } else
          style = hit(r.race)
            ? { height: '100%', background: color }
            : hit(r.sprint)
              ? { height: '45%', border: `1.5px solid ${color}` }
              : out(r.race)
                ? { height: 4, background: 'var(--s-critical)' }
                : { height: 2, background: 'var(--surface-3)' };
        return <span key={r.round} className="min-w-0 flex-1 rounded-[2px]" style={style} title={r.name} />;
      })}
    </div>
  );
}

/** What the strips' marks mean. */
export function StripLegend({ color }: { color: string }) {
  const { t } = useTranslation();
  const items: [string, CSSProperties][] = [
    [t('profile.legend.race'), { background: color }],
    [t('profile.legend.sprint'), { border: `1.5px solid ${color}` }],
    [t('profile.legend.out'), { background: 'var(--s-critical)' }],
    [t('profile.legend.upcoming'), { border: '1px solid var(--border)' }],
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3" data-testid="strip-legend">
      {items.map(([label, style]) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px]" style={style} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** A figure with its strip, for the row under the profile's header. */
export function StripTile({
  label,
  value,
  sub,
  children,
  testId,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="min-w-0 rounded-panel border border-line bg-surface-1 p-4" data-testid={testId}>
      <div className="truncate font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
        {label}
      </div>
      <div className="mt-1.5 font-display text-3xl leading-none font-extrabold tabular">{value}</div>
      {sub ? <div className="mt-1.5 truncate text-xs text-ink-2">{sub}</div> : null}
      {children}
    </div>
  );
}

/** How often a driver finished where in the Grands Prix, best place on top. */
export function FinishDistribution({ rounds, color }: { rounds: ProfileRound[]; color: string }) {
  const { t } = useTranslation();
  const counts: number[] = [];
  let dnf = 0;
  for (const r of rounds) {
    if (r.race?.pos !== undefined) counts[r.race.pos - 1] = (counts[r.race.pos - 1] ?? 0) + 1;
    else if (out(r.race)) dnf++;
  }
  const finishes = rounds.flatMap((r) => (r.race?.pos !== undefined ? [r.race.pos] : []));
  if (!finishes.length && !dnf) return <p className="text-sm text-ink-3">{t('profile.noResults')}</p>;
  const rows: [string, number][] = [
    ...Array.from({ length: counts.length }, (_, i): [string, number] => [`P${i + 1}`, counts[i] ?? 0]),
    ...(dnf ? [['DNF', dnf] as [string, number]] : []),
  ];
  const max = Math.max(1, ...rows.map(([, n]) => n));
  const avg = finishes.length ? finishes.reduce((a, b) => a + b, 0) / finishes.length : undefined;
  return (
    <div data-testid="finish-distribution">
      <div className="mb-3 flex gap-6 text-sm">
        <span>
          <span className="block text-xs text-ink-3">{t('profile.best')}</span>
          <span className="font-display text-xl font-bold">
            {finishes.length ? `P${Math.min(...finishes)}` : '–'}
          </span>
        </span>
        <span>
          <span className="block text-xs text-ink-3">{t('profile.average')}</span>
          <span className="font-display text-xl font-bold">{avg !== undefined ? avg.toFixed(1) : '–'}</span>
        </span>
      </div>
      <ul className="flex flex-col gap-0.5 text-xs tabular">
        {rows.map(([label, n]) => (
          <li key={label} className="flex items-center gap-2">
            <span className="w-8 shrink-0 text-right text-ink-3">{label}</span>
            <span className="h-4 flex-1">
              {n ? (
                <span
                  className="flex h-full items-center rounded-r-sm pl-1.5 text-[0.6875rem] font-semibold text-black"
                  style={{
                    width: `${Math.max(6, (n / max) * 100)}%`,
                    background: label === 'DNF' ? 'var(--s-critical)' : color,
                  }}
                >
                  {n}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Each Grand Prix from grid slot to finish: hollow where they started, filled where they ended. */
export function GridToFinish({ rounds }: { rounds: ProfileRound[] }) {
  const { t } = useTranslation();
  const rows = rounds.filter((r) => r.race && r.race.grid);
  if (!rows.length) return <p className="text-sm text-ink-3">{t('profile.noResults')}</p>;
  const n = Math.max(20, ...rows.flatMap((r) => [r.race!.grid ?? 0, r.race!.pos ?? 0]));
  const x = (p: number) => `${((p - 1) / (n - 1)) * 100}%`;
  return (
    <div data-testid="grid-to-finish">
      <div className="mb-1 flex text-[0.625rem] text-ink-3">
        <span className="w-28 shrink-0" />
        <span className="relative h-3 flex-1">
          {[1, 5, 10, 15, 20]
            .filter((p) => p <= n)
            .map((p) => (
              <span key={p} className="absolute -translate-x-1/2" style={{ left: x(p) }}>
                P{p}
              </span>
            ))}
        </span>
        <span className="w-10 shrink-0" />
      </div>
      <ul className="flex flex-col text-xs">
        {rows.map((r) => {
          const grid = r.race!.grid!;
          const pos = r.race!.pos;
          const end = pos ?? n;
          const delta = pos !== undefined ? grid - pos : undefined;
          const tone =
            delta === undefined
              ? 'var(--s-critical)'
              : delta > 0
                ? 'var(--t-green)'
                : delta < 0
                  ? 'var(--s-critical)'
                  : 'var(--ink-3)';
          return (
            <li key={r.round} className="flex h-6 items-center border-t border-line/30">
              <span className="w-28 shrink-0 truncate pr-2 text-ink-2" title={r.name}>
                {r.name.replace(/ Grand Prix$/, '')}
              </span>
              <span className="relative h-full flex-1">
                <span className="absolute top-1/2 h-px w-full bg-line/60" />
                <span
                  className="absolute top-1/2 h-0.5 -translate-y-1/2"
                  style={{
                    left: x(Math.min(grid, end)),
                    width: `calc(${x(Math.max(grid, end))} - ${x(Math.min(grid, end))})`,
                    background: tone,
                  }}
                />
                <span
                  className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-surface-1"
                  style={{ left: x(grid), borderColor: 'var(--ink-2)' }}
                  title={`${t('profile.grid')} P${grid}`}
                />
                <span
                  className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ left: x(end), background: tone }}
                  title={`${t('profile.finish')} ${r.race!.text}`}
                />
              </span>
              <span className="w-10 shrink-0 text-right font-semibold tabular" style={{ color: tone }}>
                {delta === undefined ? r.race!.outcome.toUpperCase() : delta > 0 ? `+${delta}` : delta}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Two drivers side by side: who was ahead how often, and their points together. */
export function HeadToHeadBars({
  h2h,
  left,
  right,
  quali,
  note,
}: {
  h2h: HeadToHead;
  left: { label: string; color: string };
  right: { label: string; color: string };
  /** Ahead in qualifying, where known. */
  quali?: [number, number];
  /** Under the bars; by default how many weekends they were teammates. */
  note?: string;
}) {
  const { t } = useTranslation();
  const rows: [string, [number, number]][] = [
    [t('profile.h2hRace'), h2h.race],
    ...(quali ? [[t('driverCompare.h2hQuali'), quali] as [string, [number, number]]] : []),
    [t('profile.h2hGrid'), h2h.grid],
    [t('profile.h2hPoints'), h2h.points],
  ];
  return (
    <div data-testid="head-to-head">
      <div className="mb-3 flex justify-between text-sm font-bold">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-1 rounded-sm" style={{ background: left.color }} />
          {left.label}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {right.label}
          <span className="h-3.5 w-1 rounded-sm" style={{ background: right.color }} />
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map(([label, [a, b]]) => {
          const sum = a + b;
          return (
            <li key={label}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-display text-base font-bold tabular">{a}</span>
                <span className="text-ink-3">{label}</span>
                <span className="font-display text-base font-bold tabular">{b}</span>
              </div>
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-3">
                {sum ? (
                  <>
                    <span style={{ width: `${(a / sum) * 100}%`, background: left.color }} />
                    <span style={{ width: `${(b / sum) * 100}%`, background: right.color }} />
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[0.6875rem] text-ink-3">
        {note ?? t('profile.weekends', { count: h2h.weekends })}
      </p>
    </div>
  );
}

/** A result as the matrix shows it: the place, or what kept them from one. */
export const resultText = (r?: SeasonResult) =>
  !r
    ? ''
    : r.pos !== undefined
      ? `P${r.pos}`
      : ({ dnf: 'DNF', dns: 'DNS', dsq: 'DSQ', nc: 'NC', finished: r.text } as const)[r.outcome];

/** A team's logo from formula1.com; nothing where it has none or the image does not load. */
export function TeamLogo({
  id,
  year,
  variant = 'colour',
  height = 256,
  className,
}: {
  id: string;
  year: number;
  variant?: 'colour' | 'white';
  height?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = teamLogo(id, year, variant, height);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-contain ${className ?? ''}`}
      data-testid="team-logo"
    />
  );
}

/** A team's car for the season from formula1.com, nose to the right; nothing where it has none. */
export function TeamCar({
  id,
  year,
  width = 1200,
  className,
}: {
  id: string;
  year: number;
  width?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = teamCar(id, year, width);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-contain ${className ?? ''}`}
      data-testid="team-car"
    />
  );
}

/** A team's facts as formula1.com lists them: base, chiefs, chassis, power unit, first entry, titles. */
export function TeamFactsList({ facts, compact }: { facts: TeamFacts; compact?: boolean }) {
  const { t } = useTranslation();
  const rows: [string, string | number][] = [
    ...(compact ? [] : [[t('teamFacts.fullName'), facts.fullName] as [string, string]]),
    [t('teamFacts.base'), facts.base],
    [t('teamFacts.chief'), facts.chief],
    [t('teamFacts.technicalChief'), facts.technicalChief],
    [t('teamFacts.chassis'), facts.chassis],
    [t('teamFacts.powerUnit'), facts.powerUnit],
    [t('teamFacts.firstEntry'), facts.firstEntry],
    [t('teamFacts.titles'), facts.titles],
  ];
  return (
    <dl
      className={`grid gap-x-4 gap-y-2 text-sm ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}
      data-testid="team-facts"
    >
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">{label}</dt>
          <dd className="truncate font-semibold" title={String(value)}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A nationality's flag from formula1.com, before its name; just the name where there is no flag. */
export function Nationality({ nationality, className }: { nationality: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = nationalityFlag(nationality);
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ''}`}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
          data-testid="nationality-flag"
        />
      ) : null}
      {nationality}
    </span>
  );
}
