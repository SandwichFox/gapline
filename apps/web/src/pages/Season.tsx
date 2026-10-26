// A season at a glance (f1cosmos' "Race Results"): every Grand Prix's pole, sprint and podium, every
// driver's results round by round, and how often each finished where.

import {
  resultDistribution,
  standingsProgression,
  type SeasonResponse,
  type SeasonResult,
} from '@f1dash/core';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { Card } from '../components/Card';
import { Chip } from '../components/Panel';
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
    <div className="mx-auto max-w-7xl p-4 md:p-6" data-testid="season">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t('season.title')}</h1>
        <div className="flex gap-1">
          {(['gp', 'matrix', 'distribution'] as const).map((v) => (
            <Chip key={v} active={view === v} onClick={() => set({ view: v })}>
              {t(`season.view.${v}`)}
            </Chip>
          ))}
        </div>
        <YearSelect year={year} onChange={(y) => set({ year: String(y) })} from={1950} />
      </div>
      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? <p className="text-s-critical">{t('common.error', { message: error.message })}</p> : null}
      {data ? (
        view === 'gp' ? (
          <GrandsPrix season={data} />
        ) : view === 'matrix' ? (
          <Matrix season={data} />
        ) : (
          <Distribution season={data} />
        )
      ) : null}
    </div>
  );
}

function useNames(season: SeasonResponse) {
  return useMemo(() => new Map(season.drivers.map((d) => [d.id, d])), [season]);
}

function Driver({ season, id }: { season: SeasonResponse; id?: string }) {
  const d = useNames(season).get(id ?? '');
  if (!id) return <span className="text-ink-3">–</span>;
  return (
    <span className="inline-flex items-center gap-1.5" title={d?.name}>
      <span className="h-3.5 w-1 rounded-sm" style={{ background: d?.color ?? 'var(--ink-3)' }} />
      {d?.code ?? id}
    </span>
  );
}

function GrandsPrix({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const sprints = season.rounds.some((r) => r.sprint);
  return (
    <Card title={t('season.view.gp')}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap tabular" data-testid="season-gp">
          <thead className="text-[0.625rem] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="py-1 pr-2 text-right font-semibold">{t('season.round')}</th>
              <th className="px-2 text-left font-semibold">{t('season.gp')}</th>
              <th className="px-2 text-left font-semibold">{t('season.pole')}</th>
              {sprints ? (
                <>
                  <th className="px-2 text-left font-semibold">{t('season.sprintPole')}</th>
                  <th className="px-2 text-left font-semibold">{t('season.sprintWinner')}</th>
                </>
              ) : null}
              <th className="px-2 text-left font-semibold">{t('season.first')}</th>
              <th className="px-2 text-left font-semibold">{t('season.second')}</th>
              <th className="px-2 text-left font-semibold">{t('season.third')}</th>
            </tr>
          </thead>
          <tbody>
            {season.rounds.map((r) => {
              const raced = Object.keys(r.race).length > 0;
              return (
                <tr key={r.round} className={`border-t border-line/50 ${raced ? '' : 'text-ink-3'}`}>
                  <td className="py-1 pr-2 text-right text-ink-3">{r.round}</td>
                  <td className="px-2">
                    {raced ? (
                      <Link
                        to={`/results/${season.year}/${r.round}`}
                        className="underline-offset-2 hover:underline"
                      >
                        {r.name}
                      </Link>
                    ) : (
                      <>
                        {r.name}{' '}
                        <span className="text-xs">
                          {formatDate(r.date, { day: '2-digit', month: 'short' })}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="px-2">{raced || r.pole ? <Driver season={season} id={r.pole} /> : null}</td>
                  {sprints ? (
                    <>
                      <td className="px-2">
                        {r.sprint ? <Driver season={season} id={r.sprintPole} /> : null}
                      </td>
                      <td className="px-2">
                        {r.sprint ? <Driver season={season} id={r.sprintWinner} /> : null}
                      </td>
                    </>
                  ) : null}
                  {[0, 1, 2].map((i) => (
                    <td key={i} className={`px-2 ${i === 0 ? 'font-semibold' : ''}`}>
                      {raced ? <Driver season={season} id={r.podium[i]} /> : null}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const resultLabel = (r: SeasonResult) =>
  r.pos !== undefined
    ? String(r.pos)
    : ({ dnf: 'DNF', dns: 'DNS', dsq: 'DSQ', nc: 'NC', finished: '' } as const)[r.outcome];

function cellClass(r: SeasonResult | undefined): string {
  if (!r) return 'text-ink-3';
  if (r.pos === 1) return 'bg-[#d4a017]/35 font-semibold';
  if (r.pos === 2) return 'bg-[#a8a9ad]/35 font-semibold';
  if (r.pos === 3) return 'bg-[#b06f3c]/35 font-semibold';
  if (r.points > 0) return 'bg-t-green/15';
  if (r.outcome === 'dnf' || r.outcome === 'dsq') return 'bg-s-critical/15 text-ink-2';
  if (r.outcome === 'dns' || r.outcome === 'nc') return 'text-ink-3';
  return 'text-ink-2';
}

/** Every driver's Grand Prix results round by round, in championship order. */
function Matrix({ season }: { season: SeasonResponse }) {
  const { t } = useTranslation();
  const progression = useMemo(() => standingsProgression(season, 'driver'), [season]);
  const rounds = season.rounds.filter((r) => progression.rounds.includes(r.round));
  return (
    <Card title={t('season.view.matrix')} note={t('season.matrixNote')}>
      <div className="overflow-x-auto">
        <table className="text-xs whitespace-nowrap tabular" data-testid="season-matrix">
          <thead className="text-[0.625rem] text-ink-3">
            <tr>
              <th className="sticky left-0 z-[1] bg-surface-1 py-1 pr-2 text-left font-semibold uppercase">
                {t('tower.driver')}
              </th>
              {rounds.map((r) => (
                <th key={r.round} className="w-8 px-0.5 text-center font-semibold" title={r.name}>
                  {r.round}
                </th>
              ))}
              <th className="px-2 text-right font-semibold uppercase">{t('season.stat.points')}</th>
            </tr>
          </thead>
          <tbody>
            {progression.ids.map((id) => (
              <tr key={id} className="border-t border-line/40" data-testid="season-row">
                <td className="sticky left-0 z-[1] bg-surface-1 py-0.5 pr-2 font-semibold">
                  <Driver season={season} id={id} />
                </td>
                {rounds.map((r) => {
                  const res = r.race[id];
                  return (
                    <td
                      key={r.round}
                      className={`px-0.5 py-0.5 text-center ${cellClass(res)}`}
                      title={res ? `${r.name}: ${res.text}` : r.name}
                    >
                      {res ? resultLabel(res) : ''}
                    </td>
                  );
                })}
                <td className="px-2 text-right font-semibold">{progression.points[id]!.at(-1)}</td>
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
      <label className="mb-2 flex items-center gap-1.5 text-sm text-ink-2">
        <input type="checkbox" checked={sprints} onChange={() => setSprints(!sprints)} />
        {t('season.withSprints')}
      </label>
      <div className="overflow-x-auto">
        <table className="text-xs whitespace-nowrap tabular" data-testid="season-distribution">
          <thead className="text-[0.625rem] text-ink-3">
            <tr>
              <th className="sticky left-0 z-[1] bg-surface-1 py-1 pr-2 text-left font-semibold uppercase">
                {t('tower.driver')}
              </th>
              {Array.from({ length: width }, (_, i) => (
                <th key={i} className="w-7 text-center font-semibold">
                  P{i + 1}
                </th>
              ))}
              <th className="w-9 text-center font-semibold">DNF</th>
            </tr>
          </thead>
          <tbody>
            {progression.ids.map((id) => {
              const d = dist.get(id);
              return (
                <tr key={id} className="border-t border-line/40">
                  <td className="sticky left-0 z-[1] bg-surface-1 py-0.5 pr-2 font-semibold">
                    <Driver season={season} id={id} />
                  </td>
                  {Array.from({ length: width }, (_, i) => {
                    const n = d?.counts[i] ?? 0;
                    return (
                      <td key={i} className="text-center" style={shade(n)}>
                        {n || ''}
                      </td>
                    );
                  })}
                  <td className="text-center" style={shade(d?.dnf ?? 0)}>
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
