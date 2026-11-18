import { DRS_MS, detectBattles, selectDriverRows } from '@gapline/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { TeamBar } from '../ui/HeadTabs';
import { Empty } from '../ui/Panel';
import { LiveFace } from '../driver/LiveFace';

export function Battles() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const select = useUi((s) => s.select);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const { battles, pairs } = useMemo(() => detectBattles(rows, state.derived.laps), [rows, state]);
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const watch = pairs.filter((p) => p.intervalMs > DRS_MS && (p.closingMsPerLap ?? 0) > 0);

  if (!battles.length && !watch.length) return <Empty>{t('battles.none')}</Empty>;

  const Car = ({ num }: { num: string }) => {
    const r = byNum.get(num);
    return (
      <button
        type="button"
        onClick={() => select(num)}
        className="inline-flex items-center gap-1.5 font-bold hover:underline"
      >
        <TeamBar color={r?.color} />
        <LiveFace row={r} />
        {r?.tla ?? num}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3 p-3 text-[0.8125rem]" data-testid="battles">
      {battles.length ? (
        <section>
          <h3 className="mb-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('battles.drsRange')}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {battles.map((b) => (
              <li key={b.cars.join('-')} className="rounded-md bg-surface-2 px-2 py-1.5">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="mr-1 text-xs text-ink-3">P{byNum.get(b.cars[0]!)?.position}</span>
                  {b.cars.map((num, i) => (
                    <span key={num} className="inline-flex items-center gap-1.5">
                      {i > 0 ? (
                        <span className="text-xs text-ink-3 tabular">
                          {(b.pairs[i - 1]!.intervalMs / 1000).toFixed(3)}
                        </span>
                      ) : null}
                      <Car num={num} />
                    </span>
                  ))}
                  {b.cars.length > 2 ? (
                    <span className="ml-auto rounded bg-t-green/15 px-1 text-[0.625rem] font-semibold text-t-green uppercase">
                      {t('battles.train', { n: b.cars.length })}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {watch.length ? (
        <section>
          <h3 className="mb-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
            {t('battles.closing')}
          </h3>
          <ul className="flex flex-col gap-1">
            {watch.map((p) => (
              <li key={p.behind} className="flex items-center gap-2">
                <Car num={p.behind} />
                <span className="text-ink-3">→</span>
                <Car num={p.ahead} />
                <span className="tabular">{(p.intervalMs / 1000).toFixed(1)} s</span>
                <span className="ml-auto text-xs text-ink-2 tabular">
                  {t('battles.rate', { s: ((p.closingMsPerLap ?? 0) / 1000).toFixed(2) })}
                  {p.lapsToDrs ? ` · ${t('battles.drsIn', { count: p.lapsToDrs })}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
