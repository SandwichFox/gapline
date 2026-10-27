import {
  isQualiLike,
  isRaceLike,
  kindOfInfo,
  latestCarAt,
  projectQualifying,
  selectDriverRows,
  selectTyreInfo,
  theoreticalBest,
} from '@f1dash/core';
import { useCallback, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackNow } from '../lib/hooks';
import { useSettings, type ColumnId } from '../lib/settings';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Empty } from './Panel';
import { availableViews, towerColumns, type Column } from './tower/columns';
import { ViewTabs } from './tower/ViewTabs';

const PINNED = 'sticky z-[1] flex items-center self-stretch bg-(--pin-bg)';

export function TimingTower() {
  const { t } = useTranslation();
  // What scrolls beneath the head and the pinned columns has to go: the classic design paints them
  // solid; on glass that would be a dark block on the clear panel, so what passes under them is cut
  // off at their edge instead (--sx, --clip-y; see index.css).
  const detach = useRef<() => void>(undefined);
  const measure = useRef<() => void>(undefined);
  const root = useCallback((el: HTMLDivElement | null) => {
    detach.current?.();
    detach.current = measure.current = undefined;
    const box = el?.parentElement;
    if (!el || !box) return;
    const update = () => {
      el.toggleAttribute('data-scrolled-x', box.scrollLeft > 0);
      el.style.setProperty('--sx', `${box.scrollLeft}px`);
      const head = el.querySelector('.tower-head')?.getBoundingClientRect();
      const rows = el.querySelector('.tower-rows')?.getBoundingClientRect();
      const under = head && rows ? Math.max(0, head.bottom - rows.top) : 0;
      el.style.setProperty('--clip-y', `${under}px`);
    };
    box.addEventListener('scroll', update, { passive: true });
    update();
    measure.current = update;
    detach.current = () => box.removeEventListener('scroll', update);
  }, []);
  const state = useSession((s) => s.state);
  const mode = useSession((s) => s.mode);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const kind = kindOfInfo(state.topics.SessionInfo);
  const part = state.topics.TimingData?.SessionPart;
  const noEntries = state.topics.TimingData?.NoEntries;
  const settings = useSettings();
  const { columns: visible, gapMode, favorites, speedUnit, towerView, set, toggleFavorite } = settings;
  const capabilities = useSession((s) => s.capabilities);
  const lapsOnly = capabilities?.lapsOnly ?? false;
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const openDrawer = useUi((s) => s.openDrawer);

  const race = isRaceLike(kind);
  const quali = isQualiLike(kind);
  // A saved view the session can't show (grid in practice, say) falls back to the lap view.
  const views = availableViews({ race, quali, lapsOnly });
  const view = views.includes(towerView) ? towerView : 'lap';

  // The car view follows the cars a few times per second.
  const telemetry = useSession((s) => s.telemetry);
  useSession((s) => (view === 'car' ? s.telemetryVersion : 0));
  const now = usePlaybackNow(view === 'car' ? 250 : 60_000);

  // Lap-by-lap sessions have no sector, tyre or speed data.
  const show = (id: ColumnId) =>
    visible[id] &&
    !(
      lapsOnly &&
      (id === 'sectors' || id === 'miniSectors' || id === 'tyre' || id === 'speedTrap' || id === 'theoBest')
    );
  const theo = useMemo(
    () =>
      view === 'lap' && visible.theoBest
        ? new Map(rows.map((r) => [r.num, theoreticalBest(state, r.num)]))
        : undefined,
    [view, visible.theoBest, rows, state],
  );
  const tyres = useMemo(() => selectTyreInfo(state), [state]);
  const qualifying = useMemo(() => (view === 'quali' ? projectQualifying(state) : undefined), [view, state]);

  // The head's height changes with the view (the car view can add a hint below it).
  const carData = capabilities?.carData;
  useLayoutEffect(() => measure.current?.(), [view, carData]);

  if (rows.length === 0) return <Empty>{t('tower.empty')}</Empty>;

  const columns: Column[] = towerColumns(view, {
    t,
    race,
    quali,
    part,
    show,
    gapMode,
    toggleGapMode: () => set({ gapMode: gapMode === 'interval' ? 'gap' : 'interval' }),
    speedUnit,
    favorites,
    toggleFavorite,
    theo,
    tyres,
    car: (num) => latestCarAt(telemetry.car.get(num), now),
    qualifying,
  });
  const template = columns.map((c) => c.width).join(' ');
  // Where each column starts in a row (0.5rem padding and gaps), and where the pinned ones end.
  const starts = columns.map(
    (_, k) => `calc(${['0.5rem', ...columns.slice(0, k).flatMap((c) => [c.width, '0.5rem'])].join(' + ')})`,
  );
  const pinEnd = starts[columns.findIndex((c) => !c.pin)] ?? '0px';
  const scrolls = (k: number) => ({ '--x': starts[k] }) as CSSProperties;
  // Elimination line in qualifying: cars below the next part's entry count drop out.
  const dropAfter = quali && part && noEntries?.[part] ? noEntries[part] : undefined;
  const carHint =
    view === 'car' && capabilities && !capabilities.carData
      ? t(mode === 'live' ? 'tower.carHintLive' : 'tower.carHintReplay')
      : undefined;

  return (
    <div
      ref={root}
      className="min-w-max text-[0.8125rem] tabular"
      role="table"
      aria-label={t('panels.timing')}
      style={{ '--pin-end': pinEnd } as CSSProperties}
    >
      <div className="tower-head sticky top-0 z-10 bg-surface-1">
        {views.length > 1 ? (
          <ViewTabs views={views} view={view} onChange={(v) => set({ towerView: v })} />
        ) : null}
        <div
          role="row"
          className="tower-row grid h-9 grid-rows-[100%] items-center gap-x-2 border-b border-line bg-(--row-bg) px-2 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase [--row-bg:var(--row-base)]"
          style={{ gridTemplateColumns: template }}
        >
          {columns.map((c, k) => (
            <div
              key={c.id}
              role="columnheader"
              title={c.title}
              onClick={c.onHeaderClick}
              className={`${alignClass(c.align, c.pin)} ${c.pin ? PINNED : 'tower-scrolls'} ${c.onHeaderClick ? 'cursor-pointer select-none hover:text-ink-1' : ''}`}
              style={c.pin ?? scrolls(k)}
            >
              {c.header}
            </div>
          ))}
        </div>
      </div>
      {carHint ? (
        <p data-testid="tower-car-hint" className="sticky left-0 w-fit px-3 py-1.5 text-xs text-ink-3">
          {carHint}
        </p>
      ) : null}
      <div role="rowgroup" className="tower-rows">
        {rows.map((r, i) => {
          const out = r.retired || r.stopped || r.knockedOut;
          const isSelected = selected === r.num;
          const style: CSSProperties = { gridTemplateColumns: template };
          return (
            <div
              key={r.num}
              role="row"
              data-testid="tower-row"
              data-driver={r.tla}
              data-player={r.player || undefined}
              aria-selected={isSelected}
              onClick={() => select(isSelected ? undefined : r.num)}
              onDoubleClick={() => openDrawer(r.num)}
              className={`tower-row grid h-[2.25rem] cursor-pointer items-center select-none gap-x-2 bg-(--row-bg) px-2 ${
                isSelected
                  ? '[--row-bg:var(--surface-3)]'
                  : r.player
                    ? '[--row-bg:color-mix(in_srgb,var(--accent)_14%,var(--row-base))]'
                    : favorites.includes(r.tla)
                      ? '[--row-bg:var(--surface-2)]'
                      : '[--row-bg:var(--row-base)] hover:[--row-bg:var(--surface-2)]'
              } ${out ? 'opacity-45' : ''} ${dropAfter && i === dropAfter - 1 ? 'border-b border-dashed border-s-critical' : 'border-b border-line/40'}`}
              style={style}
            >
              {columns.map((c, k) => (
                <div
                  key={c.id}
                  role="cell"
                  className={`min-w-0 truncate ${alignClass(c.align, c.pin)} ${c.pin ? PINNED : 'tower-scrolls'}`}
                  style={c.pin ?? scrolls(k)}
                >
                  {c.cell(r, i)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function alignClass(a: Column['align'], pinned?: CSSProperties) {
  // Pinned cells are flex boxes, aligned by justify rather than text-align.
  if (pinned) return a === 'right' ? 'justify-end' : a === 'center' ? 'justify-center' : '';
  return a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '';
}
