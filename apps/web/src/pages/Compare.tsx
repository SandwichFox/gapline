// Any two drivers' seasons side by side: who was ahead how often, their figures row by row (the
// better one stands out), and the points gap between them round by round.

import { championshipOrder, compareDrivers, type DriverSeason, type SeasonResponse } from '@gapline/core';
import { ArrowLeftRight, ChevronLeft } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { Card } from '../components/ui/Card';
import { LineChart } from '../components/charts/LineChart';
import { HeadToHeadBars, Photo, SplitName, TeamLogo } from '../components/profile/parts';
import { PillSelect } from '../components/ui/PillSelect';
import { TopBar } from '../components/ui/TopBar';
import { ShareCardButton } from '../components/ui/ShareCardButton';
import { useSeason } from '../lib/data/api';
import { nationalityFlag } from '../lib/data/f1media';
import { cardSlug, renderCompareCard } from '../lib/ui/shareCard';
import { SeasonState, teamName } from './Drivers';
import { usePhotos } from '../lib/data/photos';
import { YearSelect } from './Schedule';

/** Which figures to compare, and whether less is better. */
const ROWS: { key: keyof DriverSeason; lower?: boolean; decimals?: number }[] = [
  { key: 'points' },
  { key: 'wins' },
  { key: 'podiums' },
  { key: 'poles' },
  { key: 'q3' },
  { key: 'bestQuali', lower: true },
  { key: 'avgQuali', lower: true, decimals: 1 },
  { key: 'bestFinish', lower: true },
  { key: 'avgFinish', lower: true, decimals: 1 },
  { key: 'pointsFinishes' },
  { key: 'fastestLaps' },
  { key: 'sprintPoints' },
  { key: 'sprintWins' },
  { key: 'sprintPodiums' },
  { key: 'dnfs', lower: true },
];

export function Compare() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, isLoading, error } = useSeason(year);
  const photos = usePhotos(year, data);
  const order = useMemo(() => (data ? championshipOrder(data, 'driver') : []), [data]);
  const known = (id: string | null) => (id && data?.drivers.some((d) => d.id === id) ? id : undefined);
  // By default the top two; a missing second pick takes the best placed one who is not the first.
  const a = known(params.get('a')) ?? order[0]?.id;
  const b = known(params.get('b')) ?? order.find((x) => x.id !== a)?.id;
  const set = (next: Record<string, string | number | undefined>) => {
    const merged = { ...Object.fromEntries(params), year: String(year), a, b, ...next };
    setParams(
      Object.fromEntries(
        Object.entries(merged)
          .filter((e): e is [string, string] => e[1] !== undefined)
          .map(([k, v]) => [k, String(v)]),
      ),
    );
  };
  return (
    <div className="page" data-testid="compare">
      <TopBar title={t('driverCompare.title')} className="mb-4">
        {data && a && b ? (
          <ShareCardButton
            filename={`gapline_${year}_${cardSlug(a)}_vs_${cardSlug(b)}_compare.png`}
            render={() => renderCompareCard({ season: data, a, b, t, photos: (id) => photos(id, 320) })}
            testId="compare-share-card"
          />
        ) : null}
        <Link
          to={`/drivers?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('drivers.all')}
        </Link>
        {/* A new season keeps the pair where both raced in it. */}
        <YearSelect year={year} onChange={(y) => set({ year: y })} from={1950} />
      </TopBar>
      <SeasonState
        year={year}
        season={data}
        isLoading={isLoading}
        error={error}
        onYear={(y) => set({ year: y })}
      />
      {data && a && b ? (
        <Body
          season={data}
          a={a}
          b={b}
          order={order.map((x) => x.id)}
          photos={photos}
          onPick={(side, id) => set({ [side]: id })}
          onSwap={() => set({ a: b, b: a })}
        />
      ) : null}
    </div>
  );
}

function Body({
  season,
  a,
  b,
  order,
  photos,
  onPick,
  onSwap,
}: {
  season: SeasonResponse;
  a: string;
  b: string;
  order: string[];
  photos: (id: string, size?: number) => (string | undefined)[];
  onPick: (side: 'a' | 'b', id: string) => void;
  onSwap: () => void;
}) {
  const { t } = useTranslation();
  const names = new Map(season.drivers.map((d) => [d.id, d]));
  const da = names.get(a)!;
  const db = names.get(b)!;
  const ca = da.color ?? 'var(--accent)';
  // Teammates share a colour: the second one gets a muted version of it.
  const cb =
    db.color && db.color !== da.color ? db.color : `color-mix(in srgb, ${db.color ?? ca} 45%, var(--ink-3))`;
  const c = useMemo(() => compareDrivers(season, a, b), [season, a, b]);
  const last = c.gap.at(-1);

  const pick = (side: 'a' | 'b', value: string) => (
    <PillSelect
      value={value}
      onChange={(e) => onPick(side, e.target.value)}
      aria-label={t(side === 'a' ? 'driverCompare.first' : 'driverCompare.second')}
      selectClassName="text-sm"
      data-testid={`compare-pick-${side}`}
    >
      {order.map((id) => (
        <option key={id} value={id} disabled={id === (side === 'a' ? b : a)}>
          {names.get(id)?.name ?? id}
        </option>
      ))}
    </PillSelect>
  );

  const half = (id: string, color: string, side: 'a' | 'b') => {
    const d = names.get(id)!;
    const flag = nationalityFlag(d.nationality, 48);
    return (
      <div
        className={`podium-card relative flex min-h-44 min-w-0 flex-1 overflow-hidden rounded-panel p-4 ${side === 'b' ? 'flex-row-reverse text-right' : ''}`}
        style={{ '--team': color } as CSSProperties}
        data-testid={`compare-${side}`}
      >
        <TeamLogo
          id={d.team}
          year={season.year}
          className={`logo-fade absolute top-1/2 h-28 w-56 -translate-y-1/2 opacity-70 max-sm:hidden ${side === 'a' ? 'right-0 object-[35%_50%]' : 'left-0 -scale-x-100 object-[35%_50%]'}`}
        />
        <Photo
          urls={photos(id)}
          eager
          className={`absolute bottom-0 h-[92%] object-contain object-bottom max-sm:opacity-40 ${side === 'a' ? 'right-0' : 'left-0 -scale-x-100'}`}
        />
        <div className={`relative flex min-w-0 flex-col ${side === 'b' ? 'items-end' : ''}`}>
          <div className={`flex items-center gap-2 ${side === 'b' ? 'flex-row-reverse' : ''}`}>
            {pick(side, id)}
            {flag ? (
              <img
                src={flag}
                alt={d.nationality}
                title={d.nationality}
                loading="lazy"
                className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
                data-testid="nationality-flag"
              />
            ) : null}
          </div>
          <Link to={`/drivers/${id}?year=${season.year}`} className="mt-2 hover:underline">
            <SplitName name={d.name} className="text-2xl" />
          </Link>
          <span className="text-xs text-white/75">
            {teamName(season, d.team)}
            {d.number ? <span className="ml-2 font-display font-bold text-white">{d.number}</span> : null}
          </span>
          <span className="mt-auto font-display text-3xl font-black tabular">
            {c[side].points} <span className="text-xs font-semibold">{t('home.pts')}</span>
          </span>
        </div>
      </div>
    );
  };

  const fmt = (v: number | undefined, decimals = 0) =>
    v === undefined ? '–' : decimals ? v.toFixed(decimals) : String(v);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative flex flex-col gap-3 sm:flex-row" data-testid="compare-header">
        {half(a, ca, 'a')}
        <button
          type="button"
          onClick={onSwap}
          aria-label={t('driverCompare.swap')}
          title={t('driverCompare.swap')}
          className="absolute top-1/2 left-1/2 z-10 grid size-10 -translate-1/2 place-items-center rounded-full border border-line bg-surface-1 text-ink-2 shadow hover:text-ink-1"
        >
          <ArrowLeftRight size={16} />
        </button>
        {half(b, cb, 'b')}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <Card title={t('driverCompare.figures')}>
          <ul className="flex flex-col gap-2.5" data-testid="compare-figures">
            {ROWS.map(({ key, lower, decimals }) => {
              // Compared as shown: averages that round alike are a tie.
              const shown = (v: unknown) =>
                typeof v === 'number' ? Number(v.toFixed(decimals ?? 0)) : undefined;
              const va = shown(c.a[key]);
              const vb = shown(c.b[key]);
              const better =
                va === undefined || vb === undefined || va === vb
                  ? undefined
                  : va < vb === Boolean(lower)
                    ? 'a'
                    : 'b';
              // Bars only where more is better: a share of the two together.
              const sum = !lower ? (va ?? 0) + (vb ?? 0) : 0;
              return (
                <li key={key} data-testid={`compare-row-${key}`}>
                  <div className="flex items-baseline justify-between text-xs">
                    <span
                      className={`font-display text-base tabular ${better === 'a' ? 'font-black' : 'font-semibold text-ink-2'}`}
                      style={better === 'a' ? { color: ca } : undefined}
                    >
                      {fmt(va, decimals)}
                    </span>
                    <span className="text-ink-3">{t(`driverCompare.stat.${key}`)}</span>
                    <span
                      className={`font-display text-base tabular ${better === 'b' ? 'font-black' : 'font-semibold text-ink-2'}`}
                      style={better === 'b' ? { color: cb } : undefined}
                    >
                      {fmt(vb, decimals)}
                    </span>
                  </div>
                  {sum ? (
                    <div
                      className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-surface-3"
                      aria-hidden
                    >
                      <span style={{ width: `${((va ?? 0) / sum) * 100}%`, background: ca }} />
                      <span style={{ width: `${((vb ?? 0) / sum) * 100}%`, background: cb }} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card
            title={t('driverCompare.gap')}
            note={
              last
                ? t(last.gap >= 0 ? 'driverCompare.gapAhead' : 'driverCompare.gapBehind', {
                    a: da.name,
                    b: db.name,
                    points: Math.abs(last.gap),
                  })
                : undefined
            }
          >
            <LineChart
              series={[
                {
                  id: 'gap',
                  label: t('driverCompare.gapLabel', { a: da.code ?? da.name, b: db.code ?? db.name }),
                  color: ca,
                  points: c.gap.map((g) => ({ x: g.round, y: g.gap })),
                },
              ]}
              yFormat={(v) => (v > 0 ? `+${v}` : String(v))}
              xTitle={t('season.round')}
              integerY
              ariaLabel={t('driverCompare.gap')}
              testId="compare-gap"
            />
          </Card>
          <Card title={t('driverCompare.points')}>
            <LineChart
              series={[
                {
                  id: a,
                  label: da.code ?? da.name,
                  color: ca,
                  points: c.gap.map((g) => ({ x: g.round, y: g.a })),
                },
                {
                  id: b,
                  label: db.code ?? db.name,
                  color: cb,
                  points: c.gap.map((g) => ({ x: g.round, y: g.b })),
                },
              ]}
              yFormat={(v) => String(v)}
              xTitle={t('season.round')}
              integerY
              ariaLabel={t('driverCompare.points')}
              testId="compare-points"
            />
          </Card>
          <Card title={t('driverCompare.duel')}>
            <HeadToHeadBars
              h2h={c.h2h}
              quali={c.quali}
              left={{ label: da.code ?? da.name, color: ca }}
              right={{ label: db.code ?? db.name, color: cb }}
              note={t('driverCompare.weekends', { count: c.h2h.weekends })}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
