import { formatLapTime, selectDriverRows } from '@f1dash/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTimeOfDay } from '../lib/format';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Empty } from './Panel';
import { TyreBadge } from './TyreBadge';

export function PitStops({ driver }: { driver?: string }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const timeZone = useSettings((s) => s.timeZone);
  const select = useUi((s) => s.select);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const stops = Object.entries(state.derived.pitStops)
    .filter(([num]) => !driver || num === driver)
    .flatMap(([num, list]) => list.map((p) => ({ num, ...p })))
    .sort((a, b) => b.inT - a.inT);
  const fastest = Math.min(...stops.map((s) => s.laneMs ?? Infinity));

  if (!stops.length) return <Empty>{t('pits.empty')}</Empty>;
  return (
    <table className="w-full text-[13px] tabular" data-testid="pit-stops">
      <thead className="sticky top-0 bg-surface-1 text-[10px] tracking-wide text-ink-3 uppercase">
        <tr>
          <th className="px-3 py-1.5 text-left font-semibold">{t('pits.driver')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.lap')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.lane')}</th>
          <th className="px-2 text-right font-semibold">{t('pits.stop')}</th>
          <th className="px-2 text-left font-semibold">{t('pits.tyres')}</th>
          <th className="px-3 text-right font-semibold">{t('pits.time')}</th>
        </tr>
      </thead>
      <tbody>
        {stops.map((s) => {
          const r = byNum.get(s.num);
          return (
            <tr
              key={`${s.num}-${s.inT}`}
              className="cursor-pointer border-t border-line/50 hover:bg-surface-2"
              onClick={() => select(s.num)}
            >
              <td className="px-3 py-1">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="h-3.5 w-1 rounded-sm" style={{ background: r?.color }} />
                  {r?.tla ?? s.num}
                </span>
              </td>
              <td className="px-2 text-right">{s.lap || '–'}</td>
              <td className={`px-2 text-right ${s.laneMs === fastest ? 'font-semibold text-t-purple' : ''}`}>
                {s.laneMs ? formatLapTime(s.laneMs, 1) : s.outT === undefined ? t('pits.inLane') : '–'}
              </td>
              <td className="px-2 text-right">{s.stopMs ? formatLapTime(s.stopMs, 1) : '–'}</td>
              <td className="px-2">
                <span className="inline-flex items-center gap-1">
                  {s.compoundBefore ? <TyreBadge compound={s.compoundBefore} size={15} /> : null}
                  {s.compoundAfter ? (
                    <>
                      <span className="text-ink-3">→</span>
                      <TyreBadge compound={s.compoundAfter} size={15} />
                    </>
                  ) : null}
                </span>
              </td>
              <td className="px-3 text-right text-xs text-ink-3">
                {formatTimeOfDay(s.inT, timeZone, state.topics.SessionInfo?.GmtOffset, false)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
