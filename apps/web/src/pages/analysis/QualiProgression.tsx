import { formatLapTime, qualiProgression, type SessionLaps } from '@gapline/core';
import { Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';

/** The three qualifying parts, their cut-offs, and each driver's best sectors. */
export function QualiProgression({ data }: { data: SessionLaps }) {
  const { t } = useTranslation();
  const progression = useMemo(() => qualiProgression(data), [data]);
  if (!progression) return null;

  const prefix = data.meta.kind === 'sprint-qualifying' ? 'SQ' : 'Q';
  const fmt = (ms: number | undefined) => (ms === undefined ? '–' : formatLapTime(ms));
  const partBest = new Map(progression.parts.map((p) => [p.part, p.fastest?.ms]));

  return (
    <Card title={t('quali.progression')}>
      <div className="flex flex-col gap-4" data-testid="quali-progression">
        <div className="grid gap-2 sm:grid-cols-3" data-testid="quali-parts">
          {progression.parts.map((part) => (
            <div key={part.part} className="rounded-md border border-line bg-surface-2/60 p-3 text-sm">
              <div className="mb-2 font-display text-lg font-extrabold text-accent">
                {prefix}
                {part.part}
              </div>
              {part.fastest ? (
                <div className="font-display font-bold tabular">
                  {part.fastest.tla} <span className="text-t-purple">{fmt(part.fastest.ms)}</span>
                </div>
              ) : null}
              {part.cutoff ? (
                <div className="mt-1 text-xs text-ink-2">
                  {t('quali.cutoff')}: P{part.cutoff.position} {part.cutoff.tla} {fmt(part.cutoff.ms)}
                </div>
              ) : null}
              {part.firstOut ? (
                <div className="text-xs text-s-critical">
                  {t('quali.firstOut')}: P{part.firstOut.position} {part.firstOut.tla} +
                  {fmt(part.firstOut.gapMs)}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="f1-table w-full text-sm tabular" data-testid="quali-table">
            <thead>
              <tr>
                <th className="text-right">{t('tower.pos')}</th>
                <th className="px-2 text-left">{t('tower.driver')}</th>
                {([1, 2, 3] as const).map((part) => (
                  <th key={part} className="px-2 text-right">
                    {prefix}
                    {part}
                  </th>
                ))}
                <th className="px-2 text-right">{t('analysis.gap')}</th>
                {([1, 2, 3] as const).map((sector) => (
                  <th key={sector} className="px-2 text-right">
                    S{sector}
                  </th>
                ))}
                <th className="px-2 text-right">{t('quali.ideal')}</th>
                <th className="px-2 text-right">{t('quali.potential')}</th>
              </tr>
            </thead>
            <tbody>
              {progression.rows.map((row, index) => {
                const previous = progression.rows[index - 1];
                const divider = row.knockedOutIn && previous?.knockedOutIn !== row.knockedOutIn;
                return (
                  <Fragment key={row.num}>
                    {divider ? (
                      <tr className="border-t border-s-critical/40 bg-s-critical/5 text-xs font-bold text-s-critical">
                        <td colSpan={11} className="px-2 py-1">
                          {prefix}
                          {row.knockedOutIn} · {t('quali.cutoff')}
                        </td>
                      </tr>
                    ) : null}
                    <tr className="hover:bg-surface-2/60">
                      <td className="text-right font-display font-bold">{row.position ?? '–'}</td>
                      <td className="px-2">
                        <span className="flex min-w-24 items-center gap-2">
                          <span className="h-4 w-1 rounded-sm" style={{ background: row.color }} />
                          <span className="font-display font-bold">{row.tla}</span>
                          <span className="truncate text-ink-3">{row.name}</span>
                        </span>
                      </td>
                      {row.parts.map((partMs, partIndex) => (
                        <td
                          key={partIndex}
                          className={`px-2 text-right font-display whitespace-nowrap ${partMs !== undefined && partBest.get((partIndex + 1) as 1 | 2 | 3) === partMs ? 'font-bold text-t-purple' : ''}`}
                        >
                          {fmt(partMs)}
                        </td>
                      ))}
                      <td
                        className={`px-2 text-right ${row.knockedOutIn ? 'text-s-critical' : 'text-ink-2'}`}
                      >
                        {row.gapMs !== undefined
                          ? `+${fmt(row.gapMs)}`
                          : index === 0
                            ? t('season.pole')
                            : '–'}
                      </td>
                      {row.sectors.map((sectorMs, sectorIndex) => (
                        <td
                          key={sectorIndex}
                          className={`px-2 text-right whitespace-nowrap ${sectorMs !== undefined && progression.bestSectors[sectorIndex] === sectorMs ? 'font-bold text-t-purple' : 'text-ink-2'}`}
                        >
                          {fmt(sectorMs)}
                        </td>
                      ))}
                      <td className="px-2 text-right font-display font-semibold whitespace-nowrap">
                        {fmt(row.idealMs)}
                      </td>
                      <td className="px-2 text-right text-ink-2 whitespace-nowrap">
                        {row.gainMs === undefined ? '–' : `+${fmt(row.gainMs)}`}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-3">{t('quali.progressionNote')}</p>
      </div>
    </Card>
  );
}
