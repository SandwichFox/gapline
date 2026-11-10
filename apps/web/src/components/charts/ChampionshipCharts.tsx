// The championship computed from a season's results: positions after every round, share of the
// points, and statistics (f1cosmos' "Ranking Evo", "Point Share" and "Stats").

import {
  pointShare,
  seasonStats,
  standingsProgression,
  type SeasonResponse,
  type SeasonStats,
  type StandingsBy,
} from '@gapline/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dashedAmong } from '../../lib/session/focus';
import { Card } from '../ui/Card';
import { LineChart, type Series } from './LineChart';
import { Chip } from '../ui/Panel';

const COLUMNS: (keyof Omit<SeasonStats, 'id'>)[] = [
  'points',
  'wins',
  'podiums',
  'poles',
  'pointsFinishes',
  'dnfs',
  'fastestLaps',
  'sprintWins',
  'avgFinish',
];

export function ChampionshipCharts({
  season,
  by: chosen,
}: {
  season: SeasonResponse;
  /** Drivers or teams, when the page chooses; otherwise the charts bring their own switch. */
  by?: StandingsBy;
}) {
  const { t } = useTranslation();
  const [own, setBy] = useState<StandingsBy>('driver');
  const by = chosen ?? own;
  const [sort, setSort] = useState<keyof Omit<SeasonStats, 'id'>>('points');
  const entities = by === 'driver' ? season.drivers : season.teams;
  const info = new Map(entities.map((e) => [e.id, e]));
  const label = (id: string) => info.get(id)?.code ?? info.get(id)?.name ?? id;
  const color = (id: string) => info.get(id)?.color ?? 'var(--ink-3)';

  const progression = useMemo(() => standingsProgression(season, by), [season, by]);
  const share = useMemo(() => pointShare(season, by), [season, by]);
  const stats = useMemo(() => seasonStats(season, by), [season, by]);
  if (!progression.rounds.length) return null;

  // The top ten stand out; the rest stay in the background.
  const top = progression.ids.slice(0, 10);
  const dashed = dashedAmong(top.map((id) => ({ id, color: color(id) })));
  const series: Series[] = progression.ids.map((id) => ({
    id,
    label: label(id),
    color: color(id),
    dashed: dashed.has(id),
    muted: !top.includes(id),
    points: progression.positions[id]!.map((p, i) => ({ x: progression.rounds[i]!, y: p })),
  }));
  const sorted = [...stats].sort((a, b) =>
    sort === 'avgFinish' ? (a.avgFinish ?? 99) - (b.avgFinish ?? 99) : (b[sort] ?? 0) - (a[sort] ?? 0),
  );
  const maxShare = Math.max(...share.map((s) => s.share), 0.01);

  return (
    <section className="mt-6 flex flex-col gap-4" data-testid="championship-charts">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">{t('season.analysis')}</h2>
        {chosen ? null : (
          <div className="flex gap-1">
            <Chip active={by === 'driver'} onClick={() => setBy('driver')}>
              {t('standings.drivers')}
            </Chip>
            <Chip active={by === 'team'} onClick={() => setBy('team')}>
              {t('standings.constructors')}
            </Chip>
          </div>
        )}
      </div>
      <Card title={t('season.evolution')}>
        <LineChart
          series={series}
          height={320}
          invertY
          integerY
          yDomain={[1, Math.max(2, progression.ids.length)]}
          yFormat={(v) => `P${v}`}
          xFormat={(v) => String(v)}
          xTitle={t('season.round')}
          ariaLabel={t('season.evolution')}
          testId="standings-evolution"
        />
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title={t('season.share')}>
          <ul className="flex flex-col gap-1 text-sm" data-testid="point-share">
            {share.map((s) => (
              <li key={s.id} className="grid grid-cols-[3.5rem_1fr_4.5rem] items-center gap-2 tabular">
                <span className="truncate font-semibold">{label(s.id)}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-surface-3">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(s.share / maxShare) * 100}%`, background: color(s.id) }}
                  />
                </span>
                <span className="text-right text-xs text-ink-2">{(s.share * 100).toFixed(1)} %</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t('season.stats')}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm whitespace-nowrap tabular" data-testid="season-stats">
              <thead className="text-[0.625rem] tracking-wide text-ink-3 uppercase">
                <tr>
                  <th className="py-1 pr-2 text-left font-semibold">
                    {by === 'driver' ? t('tower.driver') : t('pits.team')}
                  </th>
                  {COLUMNS.map((c) => (
                    <th key={c} className="px-1.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => setSort(c)}
                        aria-pressed={sort === c}
                        className={sort === c ? 'text-ink-1' : 'hover:text-ink-1'}
                        title={t(`season.statTitle.${c}`)}
                      >
                        {t(`season.stat.${c}`)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((s) => (
                  <tr key={s.id} className="border-t border-line/50">
                    <td className="py-1 pr-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <span className="h-3.5 w-1 rounded-sm" style={{ background: color(s.id) }} />
                        {label(s.id)}
                      </span>
                    </td>
                    {COLUMNS.map((c) => (
                      <td
                        key={c}
                        className={`px-1.5 text-right ${sort === c ? 'font-semibold' : 'text-ink-2'}`}
                      >
                        {c === 'avgFinish' ? (s.avgFinish?.toFixed(1) ?? '–') : s[c] || '–'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </section>
  );
}
