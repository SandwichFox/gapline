// How consistently everyone finished and qualified over a season: a row per driver with how often
// they took each place, shaded in their team's colour, their average and how widely they scattered.
// Lines mark the podium and points places, or in qualifying the Q3 and Q2 cut-offs.

import { positionSpread, qualiCutoffs, type SpreadKind } from '@gapline/core';
import { ChevronLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Headshot, TeamLogo } from '../components/profile/parts';
import { TopBar } from '../components/ui/TopBar';
import { useSeason } from '../lib/data/api';
import { teamLogo } from '../lib/data/f1media';
import { usePhotos } from '../lib/data/photos';
import { SeasonState, useYear } from './Drivers';
import { YearSelect } from './Schedule';

type Sort = 'avg' | 'spread';

export function Consistency() {
  const { t } = useTranslation();
  const [year, setYear] = useYear();
  const { data, isLoading, error } = useSeason(year);
  const photos = usePhotos(year, data);
  const [kind, setKind] = useState<SpreadKind>('race');
  const [sort, setSort] = useState<Sort>('avg');
  const sprints = data?.rounds.some((r) => r.sprint) ?? false;
  const qualifying = data?.rounds.some((r) => r.quali) ?? false;
  const kinds: SpreadKind[] = [
    'race',
    ...(sprints ? ['sprint' as const] : []),
    ...(qualifying ? ['quali' as const] : []),
  ];
  const shown = kinds.includes(kind) ? kind : 'race';

  const { field, rows } = useMemo(
    () => (data ? positionSpread(data, shown) : { field: 0, rows: [] }),
    [data, shown],
  );
  const sorted = useMemo(
    () => (sort === 'avg' ? rows : [...rows].sort((x, y) => (x.spread ?? Infinity) - (y.spread ?? Infinity))),
    [rows, sort],
  );
  // Where the lines go: after the last place on the near side of each.
  const lines = useMemo(() => {
    if (!data) return [];
    if (shown === 'quali') {
      const c = qualiCutoffs(data);
      return [
        ...(c.q3 ? [{ after: c.q3, label: 'Q3' }] : []),
        ...(c.q2 ? [{ after: c.q2, label: 'Q2' }] : []),
      ];
    }
    return shown === 'race'
      ? [
          { after: 3, label: t('consistency.podium') },
          { after: 10, label: t('consistency.points') },
        ]
      : [{ after: 8, label: t('consistency.points') }];
  }, [data, shown, t]);
  const lineAt = (pos: number) => lines.find((l) => l.after === pos);
  const most = Math.max(1, ...rows.flatMap((r) => r.counts));
  const names = new Map(data?.drivers.map((d) => [d.id, d]));
  const places = Array.from({ length: field }, (_, i) => i + 1);

  return (
    <div className="page" data-testid="consistency">
      <TopBar title={t('consistency.title')} className="mb-4">
        <Link
          to={`/drivers?year=${year}`}
          className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink-1"
        >
          <ChevronLeft size={16} />
          {t('drivers.all')}
        </Link>
        <YearSelect year={year} onChange={setYear} from={1950} />
      </TopBar>
      <SeasonState year={year} season={data} isLoading={isLoading} error={error} onYear={setYear} />
      {data?.drivers.length ? (
        <section className="rounded-panel border border-line bg-surface-1 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line">
            <div className="seg flex text-sm md:text-base" role="group">
              {kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={shown === k}
                  onClick={() => setKind(k)}
                  className="py-2"
                  data-testid={`consistency-${k}`}
                >
                  {t(`consistency.kind.${k}`)}
                </button>
              ))}
            </div>
            <p className="pb-1 text-xs text-ink-3">{t(`consistency.about.${shown}`)}</p>
          </div>
          <div className="overflow-x-auto">
            <table
              className="w-full border-separate border-spacing-y-0.5 text-xs tabular"
              data-testid="consistency-table"
            >
              <thead>
                <tr className="text-ink-3">
                  <th className="sticky left-0 z-10 bg-surface-1 pr-3 text-left font-semibold">
                    {t('consistency.driver')}
                  </th>
                  {places.map((p) => (
                    <th
                      key={p}
                      className={`min-w-7 px-0.5 text-center font-semibold ${lineAt(p) ? 'border-r-2 border-ink-3' : ''}`}
                      title={lineAt(p)?.label}
                    >
                      {p}
                    </th>
                  ))}
                  {shown !== 'quali' ? (
                    <th className="px-1.5 text-center font-semibold">{t('consistency.out')}</th>
                  ) : null}
                  {(['avg', 'spread'] as const).map((s) => (
                    <th key={s} className="pl-2 text-right font-semibold">
                      <button
                        type="button"
                        aria-pressed={sort === s}
                        onClick={() => setSort(s)}
                        title={t(`consistency.${s}Title`)}
                        className={sort === s ? 'text-ink-1' : 'hover:text-ink-1'}
                      >
                        {t(`consistency.${s}`)}
                      </button>
                    </th>
                  ))}
                </tr>
                {lines.length ? (
                  <tr aria-hidden>
                    <th />
                    {places.map((p) => (
                      <th key={p} className="relative h-4 p-0">
                        {lineAt(p) ? (
                          <span className="absolute right-0 bottom-0 translate-x-1/2 rounded bg-surface-3 px-1 text-[0.625rem] leading-4 font-bold whitespace-nowrap text-ink-2">
                            {lineAt(p)!.label}
                          </span>
                        ) : null}
                      </th>
                    ))}
                  </tr>
                ) : null}
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const d = names.get(r.id);
                  const color = d?.color ?? 'var(--accent)';
                  return (
                    <tr key={r.id} data-testid="consistency-row">
                      <td className="sticky left-0 z-10 bg-surface-1 py-0.5 pr-3 whitespace-nowrap">
                        <Link
                          to={`/drivers/${r.id}?year=${year}`}
                          className="group inline-flex items-center gap-2 font-semibold"
                        >
                          <Headshot
                            urls={photos(r.id, 120)}
                            name={d?.name ?? r.id}
                            color={color}
                            className="size-6 text-[0.5rem]"
                          />
                          {d?.team && teamLogo(d.team, year) ? (
                            <TeamLogo
                              id={d.team}
                              year={year}
                              height={48}
                              className="h-3.5 w-4 shrink-0 max-sm:hidden"
                            />
                          ) : (
                            <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: color }} />
                          )}
                          <span className="group-hover:underline sm:hidden">{d?.code ?? r.id}</span>
                          <span className="group-hover:underline max-sm:hidden">{d?.name ?? r.id}</span>
                        </Link>
                      </td>
                      {r.counts.map((n, i) => (
                        <td
                          key={i}
                          className={`h-7 px-0.5 text-center ${lineAt(i + 1) ? 'border-r-2 border-ink-3' : ''}`}
                          title={n ? t('consistency.cell', { count: n, pos: i + 1 }) : undefined}
                        >
                          <span
                            className={`grid h-full place-items-center rounded-sm ${!n ? 'text-transparent' : n / most >= 0.5 ? 'font-bold text-white' : 'font-bold text-ink-1'}`}
                            style={
                              n
                                ? {
                                    background: `color-mix(in srgb, ${color} ${Math.round(25 + (n / most) * 75)}%, transparent)`,
                                  }
                                : { background: 'var(--surface-2)' }
                            }
                          >
                            {n || '·'}
                          </span>
                        </td>
                      ))}
                      {shown !== 'quali' ? (
                        <td className="px-1.5 text-center text-ink-2">{r.out || ''}</td>
                      ) : null}
                      <td className="pl-2 text-right font-display text-sm font-bold">
                        {r.avg !== undefined ? r.avg.toFixed(1) : '–'}
                      </td>
                      <td className="pl-2 text-right text-ink-2">
                        {r.spread !== undefined ? r.spread.toFixed(1) : '–'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown !== 'quali' ? (
            <p className="mt-2 text-[0.6875rem] text-ink-3">{t('consistency.note')}</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
