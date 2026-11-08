// A season at a glance (f1cosmos' "Race Results"): its figures up top (who leads, who wins and takes
// poles, how many winners, how far along), then every Grand Prix's winner, pole, sprint and podium,
// every driver's results round by round, and how often each finished where.

import {
  resultDistribution,
  seasonStats,
  standingsProgression,
  type SeasonResponse,
  type SeasonResult,
  type SeasonStats,
} from '@gapline/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { Card } from '../components/Card';
import { StatTile, StatTiles } from '../components/StatTiles';
import { TopBar } from '../components/TopBar';
import { useSeason } from '../lib/api';
import { formatDate } from '../lib/format';
import { YearSelect } from './Schedule';

type View = 'gp' | 'matrix' | 'distribution';

export function Season() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const view = (params.get('view') as View | null) ?? 'gp';
  const { data, isLoading, error } = useSeason(year);
  const set = (patch: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...patch });
  return (
    <div className="page" data-testid="season">
      <TopBar title={t('season.title')} className="mb-4">
        <YearSelect year={year} onChange={(y) => set({ year: String(y) })} from={1950} />
      </TopBar>
      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data ? (
        <div className="flex flex-col gap-6">
          <Figures season={data} />
          <div className="seg flex border-b border-line text-sm md:text-base" role="group">
            {(['gp', 'matrix', 'distribution'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => set({ view: v })}
                className="py-2.5"
              >
                {t(`season.view.${v}`)}
              </button>
            ))}
          </div>
          {view === 'gp' ? (
            <GrandsPrix season={data} />
          ) : view === 'matrix' ? (
            <Matrix season={data} />
          ) : (
            <Distribution season={data} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function useNames(season: SeasonResponse) {
  return useMemo(() => new Map(season.drivers.map((d) => [d.id, d])), [season]);
}

const teamOf = (season: SeasonResponse, id?: string) =>
  season.teams.find((x) => x.id === id || x.name === id);

/** Who holds the most of something; those level with them too. */
function most(stats: SeasonStats[], key: 'wins' | 'poles'): { n: number; ids: string[] } {
  const n = Math.max(0, ...stats.map((s) => s[key]));
  return { n, ids: n ? stats.filter((s) => s[key] === n).map((s) => s.id) : [] };
}

/** The season's figures: the leader, the most wins and poles, the winners, how far along it is. */
function Figures({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const names = useNames(season);
  const stats = useMemo(() => seasonStats(season, 'driver'), [season]);
  const raced = season.rounds.filter((r) => Object.keys(r.race).length > 0);
  const leader = stats[0];
  const wins = most(stats, 'wins');
  const poles = most(stats, 'poles');
  const winners = [...new Set(raced.map((r) => r.podium[0]).filter((x): x is string => Boolean(x)))];
  const code = (id: string) => names.get(id)?.code ?? id;
  const colour = (id?: string) => (id ? names.get(id)?.color : undefined);
  const holders = (ids: string[]) => (ids.length === 1 ? names.get(ids[0]!)?.name : ids.map(code).join(', '));
  if (!raced.length) return null;
  return (
    <StatTiles testId="season-figures">
      {leader ? (
        <StatTile
          label={t('season.leader')}
          value={code(leader.id)}
          sub={`${names.get(leader.id)?.name ?? leader.id} · ${t('home.points', { points: leader.points })}`}
          color={colour(leader.id)}
        />
      ) : null}
      <StatTile
        label={t('season.mostWins')}
        value={wins.n}
        sub={holders(wins.ids)}
        color={wins.ids.length === 1 ? colour(wins.ids[0]) : undefined}
      />
      <StatTile
        label={t('season.mostPoles')}
        value={poles.n}
        sub={holders(poles.ids)}
        color={poles.ids.length === 1 ? colour(poles.ids[0]) : undefined}
      />
      <StatTile label={t('season.winners')} value={winners.length} sub={winners.map(code).join(', ')} />
      <StatTile
        label={t('season.progress')}
        value={`${raced.length} / ${season.rounds.length}`}
        sub={t('season.raced')}
      >
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
          <div
            className="h-full bg-accent"
            style={{ width: `${(raced.length / Math.max(1, season.rounds.length)) * 100}%` }}
          />
        </div>
      </StatTile>
    </StatTiles>
  );
}

function Driver({ season, id }: { season: SeasonResponse; id?: string }) {
  const d = useNames(season).get(id ?? '');
  if (!id) return <span className="text-ink-3">–</span>;
  return (
    <Link
      to={`/drivers/${id}?year=${season.year}`}
      className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline"
      title={d?.name}
    >
      <span className="h-3.5 w-1 rounded-sm" style={{ background: d?.color ?? 'var(--ink-3)' }} />
      {d?.code ?? id}
    </Link>
  );
}

/** Every Grand Prix as formula1.com's results list: the winner and their team, the pole, the sprint and the rest of the podium. */
function GrandsPrix({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const names = useNames(season);
  const sprints = season.rounds.some((r) => r.sprint);
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface-1 px-4">
      <table className="f1-table w-full text-sm whitespace-nowrap tabular" data-testid="season-gp">
        <thead>
          <tr>
            <th className="pr-3 text-right">{t('season.round')}</th>
            <th className="px-3 text-left">{t('season.gp')}</th>
            <th className="px-3 text-left">{t('season.date')}</th>
            <th className="px-3 text-left">{t('season.winner')}</th>
            <th className="px-3 text-left max-md:hidden">{t('season.team')}</th>
            <th className="px-3 text-left">{t('season.pole')}</th>
            {sprints ? <th className="px-3 text-left">{t('season.sprintWinner')}</th> : null}
            <th className="px-3 text-left">{t('season.second')}</th>
            <th className="pl-3 text-left">{t('season.third')}</th>
          </tr>
        </thead>
        <tbody>
          {season.rounds.map((r) => {
            const raced = Object.keys(r.race).length > 0;
            const winner = raced ? r.podium[0] : undefined;
            const d = winner ? names.get(winner) : undefined;
            const team = winner ? teamOf(season, r.race[winner]?.team) : undefined;
            return (
              <tr key={r.round} className={raced ? '' : 'text-ink-3'}>
                <td className="pr-3 text-right text-ink-3">{r.round}</td>
                <td className="px-3 font-semibold">
                  {raced ? (
                    <Link
                      to={`/results/${season.year}/${r.round}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {r.name}
                    </Link>
                  ) : (
                    r.name
                  )}
                </td>
                <td className="px-3 text-ink-2">{formatDate(r.date, { day: '2-digit', month: 'short' })}</td>
                <td className="px-3">
                  {d ? (
                    <Link
                      to={`/drivers/${d.id}?year=${season.year}`}
                      className="inline-flex items-center gap-2 font-bold underline-offset-2 hover:underline"
                    >
                      <span className="h-4 w-1 rounded-sm" style={{ background: team?.color ?? d.color }} />
                      {d.name}
                    </Link>
                  ) : null}
                </td>
                <td className="px-3 text-ink-2 max-md:hidden">
                  {team ? (
                    <Link
                      to={`/teams/${team.id}?year=${season.year}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {team.name}
                    </Link>
                  ) : null}
                </td>
                <td className="px-3">{raced || r.pole ? <Driver season={season} id={r.pole} /> : null}</td>
                {sprints ? (
                  <td className="px-3">{r.sprint ? <Driver season={season} id={r.sprintWinner} /> : null}</td>
                ) : null}
                <td className="px-3">{raced ? <Driver season={season} id={r.podium[1]} /> : null}</td>
                <td className="pl-3">{raced ? <Driver season={season} id={r.podium[2]} /> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const resultLabel = (r: SeasonResult) =>
  r.pos !== undefined
    ? String(r.pos)
    : ({ dnf: 'DNF', dns: 'DNS', dsq: 'DSQ', nc: 'NC', finished: '' } as const)[r.outcome];

const SHADES = {
  first: 'bg-[#d4a017]/35 font-semibold',
  second: 'bg-[#a8a9ad]/35 font-semibold',
  third: 'bg-[#b06f3c]/35 font-semibold',
  points: 'bg-t-green/15',
  out: 'bg-s-critical/15 text-ink-2',
} as const;

function cellClass(r: SeasonResult | undefined): string {
  if (!r) return 'text-ink-3';
  if (r.pos === 1) return SHADES.first;
  if (r.pos === 2) return SHADES.second;
  if (r.pos === 3) return SHADES.third;
  if (r.points > 0) return SHADES.points;
  if (r.outcome === 'dnf' || r.outcome === 'dsq') return SHADES.out;
  if (r.outcome === 'dns' || r.outcome === 'nc') return 'text-ink-3';
  return 'text-ink-2';
}

/** What the matrix's colours mean. */
function Legend() {
  const { t } = useTranslation();
  const items: [keyof typeof SHADES, string][] = [
    ['first', t('season.first')],
    ['second', t('season.second')],
    ['third', t('season.third')],
    ['points', t('season.inPoints')],
    ['out', t('season.out')],
  ];
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" data-testid="matrix-legend">
      {items.map(([k, label]) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span className={`size-3 rounded-sm ${SHADES[k]}`} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Every driver's Grand Prix results round by round, in championship order. */
function Matrix({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const progression = useMemo(() => standingsProgression(season, 'driver'), [season]);
  const rounds = season.rounds.filter((r) => progression.rounds.includes(r.round));
  return (
    <Card title={t('season.view.matrix')}>
      <Legend />
      <div className="overflow-x-auto">
        <table className="text-xs whitespace-nowrap tabular" data-testid="season-matrix">
          <thead className="text-[0.625rem] text-ink-3">
            <tr>
              <th className="sticky left-0 z-[1] bg-surface-1 py-1.5 pr-3 text-left font-semibold uppercase">
                {t('tower.driver')}
              </th>
              {rounds.map((r) => (
                <th key={r.round} className="min-w-9 px-0.5 text-center font-semibold" title={r.name}>
                  {r.round}
                </th>
              ))}
              <th className="px-3 text-right font-semibold uppercase">{t('season.stat.points')}</th>
            </tr>
          </thead>
          <tbody>
            {progression.ids.map((id) => (
              <tr key={id} className="border-t border-line/40" data-testid="season-row">
                <td className="sticky left-0 z-[1] bg-surface-1 py-1 pr-3 font-semibold">
                  <Driver season={season} id={id} />
                </td>
                {rounds.map((r) => {
                  const res = r.race[id];
                  return (
                    <td
                      key={r.round}
                      className={`h-7 px-0.5 text-center ${cellClass(res)}`}
                      title={res ? `${r.name}: ${res.text}` : r.name}
                    >
                      {res ? resultLabel(res) : ''}
                    </td>
                  );
                })}
                <td className="px-3 text-right text-sm font-bold">{progression.points[id]!.at(-1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** How often each driver finished in each position, as shades. */
function Distribution({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const [sprints, setSprints] = useState(false);
  const progression = useMemo(() => standingsProgression(season, 'driver'), [season]);
  const dist = useMemo(
    () => new Map(resultDistribution(season, { sprints }).map((d) => [d.id, d])),
    [season, sprints],
  );
  const width = Math.max(10, ...[...dist.values()].map((d) => d.counts.length));
  const max = Math.max(1, ...[...dist.values()].flatMap((d) => [...d.counts, d.dnf]));
  const shade = (n: number) =>
    n ? { background: `color-mix(in srgb, var(--t-pit) ${15 + (85 * n) / max}%, transparent)` } : undefined;
  return (
    <Card title={t('season.view.distribution')}>
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="flex items-center gap-1.5 text-sm text-ink-2">
          <input type="checkbox" checked={sprints} onChange={() => setSprints(!sprints)} />
          {t('season.withSprints')}
        </label>
        <span className="inline-flex items-center gap-2 text-xs text-ink-3" aria-hidden>
          {t('season.fewer')}
          <span
            className="h-2 w-24 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, color-mix(in srgb, var(--t-pit) 15%, transparent), var(--t-pit))',
            }}
          />
          {t('season.more')}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="text-xs whitespace-nowrap tabular" data-testid="season-distribution">
          <thead className="text-[0.625rem] text-ink-3">
            <tr>
              <th className="sticky left-0 z-[1] bg-surface-1 py-1.5 pr-3 text-left font-semibold uppercase">
                {t('tower.driver')}
              </th>
              {Array.from({ length: width }, (_, i) => (
                <th key={i} className="min-w-8 text-center font-semibold">
                  P{i + 1}
                </th>
              ))}
              <th className="min-w-9 text-center font-semibold">DNF</th>
            </tr>
          </thead>
          <tbody>
            {progression.ids.map((id) => {
              const d = dist.get(id);
              return (
                <tr key={id} className="border-t border-line/40">
                  <td className="sticky left-0 z-[1] bg-surface-1 py-1 pr-3 font-semibold">
                    <Driver season={season} id={id} />
                  </td>
                  {Array.from({ length: width }, (_, i) => {
                    const n = d?.counts[i] ?? 0;
                    return (
                      <td key={i} className="py-1 text-center" style={shade(n)}>
                        {n || ''}
                      </td>
                    );
                  })}
                  <td className="py-1 text-center" style={shade(d?.dnf ?? 0)}>
                    {d?.dnf || ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
