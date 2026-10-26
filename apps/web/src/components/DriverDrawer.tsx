import { formatLapTime, selectDriverRows, selectStints } from '@f1dash/core';
import { GitCompareArrows, Star, X } from 'lucide-react';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLayout } from '../lib/layout';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { LineChart } from './LineChart';
import { PitStops } from './PitStops';
import { TeamRadio } from './TeamRadio';
import { Telemetry } from './Telemetry';
import { TyreBadge } from './TyreBadge';

export function DriverDrawer() {
  const { t } = useTranslation();
  const open = useUi((s) => s.drawerOpen);
  const num = useUi((s) => s.selected);
  const close = useUi((s) => s.closeDrawer);
  const compare = useUi((s) => s.compare);
  const setCompare = useUi((s) => s.setCompare);
  const requestLapCompare = useUi((s) => s.requestLapCompare);
  const capabilities = useSession((s) => s.capabilities);
  const state = useSession((s) => s.state);
  const { favorites, toggleFavorite } = useSettings();
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const stints = useMemo(() => selectStints(state), [state]);
  const row = rows.find((r) => r.num === num);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open || !row) return null;
  const laps = state.derived.laps[row.num] ?? [];
  const fav = favorites.includes(row.tla);

  return (
    <aside
      role="dialog"
      aria-label={row.name}
      data-testid="driver-drawer"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-line bg-surface-1 shadow-2xl"
    >
      <header
        className="flex items-center gap-3 border-b border-line p-3"
        style={{ borderTop: `4px solid ${row.color}` }}
      >
        {row.headshot ? (
          <img src={row.headshot} alt="" className="size-12 rounded-full bg-surface-2 object-cover" />
        ) : null}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold">{row.tla}</span>
            <span className="text-sm text-ink-3">#{row.num}</span>
          </div>
          <div className="truncate text-sm text-ink-2">
            {row.name} · {row.team}
          </div>
        </div>
        <button
          type="button"
          onClick={() => toggleFavorite(row.tla)}
          aria-label={fav ? t('tower.unfavorite') : t('tower.favorite')}
          className={`ml-auto ${fav ? 'text-s-warning' : 'text-ink-3 hover:text-ink-1'}`}
        >
          <Star size={18} fill={fav ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          onClick={close}
          aria-label={t('common.close')}
          className="text-ink-3 hover:text-ink-1"
        >
          <X size={20} />
        </button>
      </header>

      <div className="scroll-thin min-h-0 flex-1 overflow-auto">
        <dl className="grid grid-cols-4 gap-px bg-line text-sm">
          <Stat label={t('drawer.position')}>{row.position ?? '–'}</Stat>
          <Stat label={t('tower.gap')}>
            {row.position === 1 ? t('tower.leader') : (row.gapToLeader ?? row.timeDiffToFastest ?? '–')}
          </Stat>
          <Stat label={t('tower.last')}>{row.lastLap.value ?? '–'}</Stat>
          <Stat label={t('tower.best')}>{row.bestLap.value ?? '–'}</Stat>
          <Stat label={t('tower.laps')}>{row.laps}</Stat>
          <Stat label={t('tower.pits')}>{row.pitStops}</Stat>
          <Stat label={t('tower.tyre')}>
            {row.tyre.compound ? (
              <span className="inline-flex items-center gap-1">
                <TyreBadge compound={row.tyre.compound} size={16} /> {row.tyre.age}
              </span>
            ) : (
              '–'
            )}
          </Stat>
          <Stat label={t('drawer.grid')}>{row.gridPos ?? '–'}</Stat>
        </dl>

        <Section title={t('drawer.compare')}>
          <select
            value={compare ?? ''}
            onChange={(e) => setCompare(e.target.value || undefined)}
            className="w-full rounded-md border border-line bg-surface-2 px-2 py-1 text-sm"
          >
            <option value="">{t('drawer.noCompare')}</option>
            {rows
              .filter((r) => r.num !== row.num)
              .map((r) => (
                <option key={r.num} value={r.num}>
                  {r.tla} – {r.name}
                </option>
              ))}
          </select>
          {capabilities?.carData ? (
            <button
              type="button"
              onClick={() => {
                requestLapCompare(row.num, compare);
                useLayout.getState().showPanel('lapCompare', 22);
                close();
                // Wait for the grid to render the panel before scrolling to it.
                setTimeout(
                  () =>
                    document.querySelector('[data-testid=lap-compare]')?.scrollIntoView({ block: 'start' }),
                  100,
                );
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-surface-2 px-2.5 py-1 text-sm hover:bg-surface-3"
              data-testid="drawer-lap-compare"
            >
              <GitCompareArrows size={14} />
              {t('compare.fromDrawer')}
            </button>
          ) : null}
        </Section>

        <Section title={t('charts.laps')}>
          {laps.some((l) => l.time) ? (
            <LineChart
              ariaLabel={t('charts.laps')}
              series={[
                {
                  id: row.num,
                  label: row.tla,
                  color: row.color,
                  points: laps
                    .filter((l) => l.time && !l.pitIn && !l.pitOut && l.lap > 1)
                    .map((l) => ({ x: l.lap, y: l.time! / 1000 })),
                },
              ]}
              yFormat={(v) => formatLapTime(v * 1000, 1)}
              xTitle={t('charts.lap')}
              height={160}
            />
          ) : (
            <p className="text-sm text-ink-3">{t('charts.noLaps')}</p>
          )}
        </Section>

        <Section title={t('drawer.stints')}>
          <ul className="flex flex-col gap-1 text-sm">
            {(stints[row.num] ?? []).map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                <TyreBadge compound={s.compound} size={16} />
                <span>{t(`tyre.${s.compound.toLowerCase()}`, { defaultValue: s.compound })}</span>
                <span className="text-ink-3 tabular">
                  {t('tyres.laps', { from: s.startLap, to: Math.max(s.endLap, s.startLap) })}
                </span>
                {s.isNew ? null : <span className="text-xs text-ink-3">{t('tyres.used')}</span>}
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t('panels.pits')}>
          <PitStops driver={row.num} />
        </Section>

        <Section title={t('panels.telemetry')}>
          <Telemetry driver={row.num} />
        </Section>

        <Section title={t('panels.radio')}>
          <div className="max-h-64">
            <TeamRadio driver={row.num} />
          </div>
        </Section>
      </div>
    </aside>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface-1 px-3 py-2">
      <dt className="text-[10px] font-medium tracking-wide text-ink-3 uppercase">{label}</dt>
      <dd className="font-semibold tabular">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line p-3">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">{title}</h3>
      {children}
    </section>
  );
}
