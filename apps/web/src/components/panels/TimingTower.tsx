import {
  isQualiLike,
  isRaceLike,
  kindOfInfo,
  latestCarAt,
  projectQualifying,
  selectDriverRows,
  selectTyreInfo,
  theoreticalBest,
} from '@gapline/core';
import { useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackNow } from '../../lib/session/hooks';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings, type ColumnId } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { useHeadSlot } from '../ui/HeadTabs';
import { Empty, InPanelHead } from '../ui/Panel';
import { availableViews, towerColumns, type Column } from '../tower/columns';
import { ViewTabs } from '../tower/ViewTabs';

const PINNED = 'sticky z-[1] flex items-center self-stretch bg-(--pin-bg)';

export function TimingTower() {
  const { t } = useTranslation();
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
  // The Broadcast design has the views as tabs in the panel's header, beside its title, and the
  // driver's photo, code, number and status on one line.
  const tabsHead = useHeadSlot();
  const broadcast = useSettings((s) => isNewDesign(s.design));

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
    broadcast,
  });
  const template = columns.map((c) => c.width).join(' ');
  // Elimination line in qualifying: cars below the next part's entry count drop out.
  const dropAfter = quali && part && noEntries?.[part] ? noEntries[part] : undefined;
  const carHint =
    view === 'car' && capabilities && !capabilities.carData
      ? t(mode === 'live' ? 'tower.carHintLive' : 'tower.carHintReplay')
      : undefined;

  return (
    <div className="min-w-max text-[0.8125rem] tabular" role="table" aria-label={t('panels.timing')}>
      <div className="tower-head sticky top-0 z-10 bg-surface-1">
        {views.length < 2 ? null : tabsHead ? (
          <InPanelHead head={tabsHead}>
            <ViewTabs views={views} view={view} onChange={(v) => set({ towerView: v })} inHead />
          </InPanelHead>
        ) : (
          <ViewTabs views={views} view={view} onChange={(v) => set({ towerView: v })} />
        )}
        <div
          role="row"
          className="tower-row grid h-8 grid-rows-[100%] items-center gap-x-2 border-b border-line bg-(--row-bg) px-2 text-[0.625rem] font-semibold tracking-wider text-ink-3 uppercase [--row-bg:var(--row-base)]"
          style={{ gridTemplateColumns: template }}
        >
          {/* A label longer than its column (a translation, a wider font) is cut off in it. */}
          {columns.map((c) => (
            <div
              key={c.id}
              role="columnheader"
              data-col={c.id}
              title={c.title}
              onClick={c.onHeaderClick}
              className={`min-w-0 truncate ${alignClass(c.align, c.pin)} ${c.pin ? PINNED : ''} ${c.onHeaderClick ? 'cursor-pointer select-none hover:text-ink-1' : ''}`}
              style={c.pin}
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
      <div role="rowgroup">
        {rows.map((r, i) => {
          const out = r.retired || r.stopped || r.knockedOut;
          const isSelected = selected === r.num;
          const style: CSSProperties = {
            gridTemplateColumns: template,
            '--team': r.color,
          } as CSSProperties;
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
              className={`tower-row grid h-[2.75rem] cursor-pointer items-center select-none gap-x-2 bg-(--row-bg) px-2 ${
                isSelected
                  ? '[--row-bg:var(--surface-3)]'
                  : r.player
                    ? '[--row-bg:color-mix(in_srgb,var(--accent)_14%,var(--row-base))]'
                    : favorites.includes(r.tla)
                      ? '[--row-bg:var(--surface-2)]'
                      : '[--row-bg:var(--row-base)] hover:[--row-bg:var(--surface-2)]'
              } ${out ? 'opacity-45' : ''} ${dropAfter && i === dropAfter - 1 ? 'border-b border-dashed border-s-critical' : 'border-b border-line/60'}`}
              style={style}
            >
              {columns.map((c) => (
                <div
                  key={c.id}
                  role="cell"
                  data-col={c.id}
                  className={`min-w-0 truncate ${alignClass(c.align, c.pin)} ${c.pin ? PINNED : ''}`}
                  style={c.pin}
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
