// Where the qualifying cut-off will end up: every car's best time in this part, the expected time
// of push laps in progress, the projected order with the elimination line, and the theoretical best.

import { formatLapTime, projectQualifying, selectDriverRows, theoreticalBest } from '@f1dash/core';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Empty, markScrolled } from './Panel';

const s3 = (ms: number) => (ms / 1000).toFixed(3);

export function QualiProjection() {
  const { t } = useTranslation();
  const state = useSession((st) => st.state);
  const select = useUi((u) => u.select);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const p = useMemo(() => projectQualifying(state), [state]);

  if (!p) return <Empty>{t('quali.none')}</Empty>;
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const name = ['Q1', 'Q2', 'Q3'][p.part - 1] ?? `Q${p.part}`;

  return (
    <div className="flex h-full flex-col text-[0.8125rem]" data-testid="quali-projection">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line px-2 py-1.5 text-xs">
        <span className="font-semibold">{name}</span>
        {p.advance !== undefined ? (
          <>
            <span className="text-ink-3">{t('quali.advance', { n: p.advance })}</span>
            <span className="tabular" data-testid="quali-cutoff">
              {t('quali.cutoff')} <span className="font-semibold">{formatLapTime(p.cutoffMs) || '–'}</span>
              {p.projectedCutoffMs !== undefined && p.projectedCutoffMs !== p.cutoffMs ? (
                <>
                  {' → '}
                  <span className="font-semibold text-s-warning">{formatLapTime(p.projectedCutoffMs)}</span>
                </>
              ) : null}
            </span>
          </>
        ) : (
          <span className="text-ink-3">{t('quali.final')}</span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto" onScroll={markScrolled}>
        <table className="w-full tabular">
          <thead className="panel-sticky sticky top-0 bg-surface-1 text-[0.625rem] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="py-1 pl-2 text-left font-semibold">{t('quali.pos')}</th>
              <th className="text-left font-semibold">{t('quali.driver')}</th>
              <th className="text-right font-semibold">{t('quali.best')}</th>
              <th className="text-right font-semibold">{t('quali.onLap')}</th>
              <th className="text-right font-semibold">{t('quali.theo')}</th>
              <th className="pr-2 text-right font-semibold">{t('quali.toCutoff')}</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => {
              const row = byNum.get(r.num);
              const theo = theoreticalBest(state, r.num);
              const moved = r.projectedPosition - r.position;
              const line = p.advance !== undefined && r.projectedPosition === p.advance;
              return (
                <Fragment key={r.num}>
                  <tr
                    onClick={() => select(r.num)}
                    className={`cursor-pointer border-t border-line/50 hover:bg-surface-2 ${
                      r.danger ? 'bg-s-critical/15' : r.rescue ? 'bg-t-green/10' : ''
                    } ${p.advance !== undefined && r.projectedPosition > p.advance ? 'text-ink-3' : ''}`}
                    data-testid="quali-row"
                    data-danger={r.danger || undefined}
                  >
                    <td className="py-1 pl-2">
                      <span className="inline-flex w-12 items-center gap-0.5 font-semibold">
                        {r.projectedPosition}
                        {moved < 0 ? <ArrowUp size={12} className="text-t-green" /> : null}
                        {moved > 0 ? <ArrowDown size={12} className="text-s-critical" /> : null}
                      </span>
                    </td>
                    <td>
                      <span className="font-semibold" style={{ color: row?.color }}>
                        {row?.tla ?? r.num}
                      </span>
                      {r.danger ? (
                        <span className="ml-1.5 text-[0.6875rem] font-bold text-s-critical uppercase">
                          {t('quali.danger')}
                        </span>
                      ) : null}
                    </td>
                    <td className="text-right">{formatLapTime(r.bestMs) || '–'}</td>
                    <td className="text-right font-semibold text-s-warning">
                      {r.projectedLapMs !== undefined ? `~${formatLapTime(r.projectedLapMs)}` : ''}
                    </td>
                    <td
                      className="text-right text-ink-2"
                      title={theo?.gainMs ? t('tower.theoGain', { s: s3(theo.gainMs) }) : undefined}
                    >
                      {theo ? formatLapTime(theo.ms) : '–'}
                    </td>
                    <td className="pr-2 text-right">
                      {r.toCutoffMs === undefined
                        ? ''
                        : r.toCutoffMs <= 0
                          ? `−${s3(-r.toCutoffMs)}`
                          : t('quali.needs', { s: s3(r.toCutoffMs) })}
                    </td>
                  </tr>
                  {line ? (
                    <tr aria-hidden>
                      <td colSpan={6} className="p-0">
                        <div
                          className="border-t-2 border-dashed border-s-critical"
                          data-testid="quali-line"
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <p className="px-2 py-1 text-[0.6875rem] text-ink-3">{t('quali.note')}</p>
      </div>
    </div>
  );
}
