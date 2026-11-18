import { ExternalLink, GripVertical, Minimize2, PictureInPicture2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ReactGridLayout, { useContainerWidth, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import { useTranslation } from 'react-i18next';
import { rowHeight } from '../../lib/ui/appearance';
import { PANEL_IDS, useLayout, type PanelId, type PanelPlacement } from '../../lib/ui/layout';
import { pipSupported, syncTheme, usePopouts } from '../../lib/ui/popout';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { useAppearance } from '../../lib/ui/use-appearance';
import { PANELS } from '../../panels/registry';
import { Panel } from '../ui/Panel';

const STACK_BELOW = 900;

export function DashboardGrid() {
  const { t } = useTranslation();
  const { placements, editing, setPlacements } = useLayout();
  // Rows grow with text size and density, so panels keep showing what they did.
  const row = rowHeight(useAppearance());
  const gap = useSettings((s) => s.panelGap);
  const windows = usePopouts((s) => s.windows);
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const stacked = width < STACK_BELOW;

  // The Broadcast design shows one panel at a time on narrow screens, picked from tabs.
  const tabbed = useSettings((s) => isNewDesign(s.design));
  const [tab, setTab] = useState<PanelId>();
  const [moreOpen, setMoreOpen] = useState(false);

  const panel = (id: PanelId) => (
    <GridPanel id={id} poppedOut={Boolean(windows[id])} editing={editing && !stacked} />
  );
  const inOrder = [...placements].sort((a, b) => a.y - b.y || a.x - b.x);
  const current = inOrder.find((p) => p.i === tab) ?? inOrder[0];
  // The F1 app's five mobile sections, while every panel in a custom layout remains reachable
  // under More. Strategy picks the most representative strategy panel the layout contains.
  const strategy = (['tyres', 'undercut', 'wheel', 'sandbox', 'stopBoard', 'pits'] as PanelId[])
    .map((id) => inOrder.find((p) => p.i === id))
    .find(Boolean);
  const primary = [
    inOrder.find((p) => p.i === 'timing'),
    inOrder.find((p) => p.i === 'map'),
    strategy,
    inOrder.find((p) => p.i === 'radio'),
  ].filter((p): p is PanelPlacement => Boolean(p));
  const primaryIds = new Set(primary.map((p) => p.i));
  const more = inOrder.filter((p) => !primaryIds.has(p.i));
  const currentIsMore = current ? !primaryIds.has(current.i) : false;
  const mobileLabel = (p: PanelPlacement) => {
    if (p.i === strategy?.i) return t('layout.preset.strategy');
    if (p.i === 'map') return t('layout.mobile.map');
    if (p.i === 'radio') return t('layout.mobile.radio');
    return t(PANELS[p.i].title);
  };

  return (
    <div ref={containerRef} data-testid="dashboard-grid">
      {!mounted ? null : stacked && tabbed ? (
        current ? (
          <div data-testid="panel-tabs">
            <div
              role="tablist"
              aria-label={t('layout.panels')}
              className="panel-tabs relative mb-3 flex border-b border-line"
            >
              {primary.map((p) => (
                <button
                  key={p.i}
                  type="button"
                  role="tab"
                  aria-selected={p.i === current.i}
                  aria-controls={`mobile-panel-${p.i}`}
                  onClick={() => {
                    setMoreOpen(false);
                    setTab(p.i);
                  }}
                  className={`relative min-w-0 flex-1 px-1 py-2.5 text-sm font-semibold whitespace-nowrap ${
                    p.i === current.i ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'
                  }`}
                >
                  {mobileLabel(p)}
                </button>
              ))}
              {more.length ? (
                <div className="relative min-w-0 flex-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={currentIsMore}
                    aria-expanded={moreOpen}
                    aria-haspopup="menu"
                    onClick={() => setMoreOpen((open) => !open)}
                    className={`relative size-full px-1 py-2.5 text-sm font-semibold whitespace-nowrap ${
                      currentIsMore ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'
                    }`}
                  >
                    {t('nav.more')}
                  </button>
                  {moreOpen ? (
                    <div
                      role="menu"
                      className="absolute top-full right-0 z-30 mt-1 max-h-[60vh] w-56 overflow-auto rounded-menu border border-line bg-surface-2 p-1 shadow-xl"
                    >
                      {more.map((p) => (
                        <button
                          key={p.i}
                          type="button"
                          role="menuitemradio"
                          aria-checked={p.i === current.i}
                          onClick={() => {
                            setTab(p.i);
                            setMoreOpen(false);
                          }}
                          className={`block w-full rounded px-2.5 py-2 text-left text-sm hover:bg-surface-3 ${
                            p.i === current.i ? 'font-semibold text-ink-1' : 'text-ink-2'
                          }`}
                        >
                          {t(PANELS[p.i].title)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div
              id={`mobile-panel-${current.i}`}
              role="tabpanel"
              className="broadcast-panel-stage"
              data-panel={current.i}
            >
              {panel(current.i)}
            </div>
          </div>
        ) : null
      ) : stacked ? (
        <div className="flex flex-col gap-2">
          {inOrder.map((p) => (
            <div key={p.i} style={{ height: Math.min(640, p.h * row + (p.h - 1) * gap) }}>
              {panel(p.i)}
            </div>
          ))}
        </div>
      ) : (
        <ReactGridLayout
          width={width}
          layout={placements.map((p) => ({ ...p, minW: PANELS[p.i].minW, minH: PANELS[p.i].minH }))}
          gridConfig={{ cols: 12, rowHeight: row, margin: [gap, gap], containerPadding: [0, 0] }}
          dragConfig={{ enabled: editing, handle: '.panel-drag' }}
          resizeConfig={{ enabled: editing, handles: ['se'] }}
          onLayoutChange={(layout: Layout) => {
            if (!editing) return;
            setPlacements(
              layout
                .filter((l) => (PANEL_IDS as readonly string[]).includes(l.i))
                .map((l): PanelPlacement => ({ i: l.i as PanelId, x: l.x, y: l.y, w: l.w, h: l.h })),
            );
          }}
        >
          {placements.map((p) => (
            <div key={p.i}>{panel(p.i)}</div>
          ))}
        </ReactGridLayout>
      )}
      <PopoutPortals />
      {placements.length === 0 ? <p className="p-6 text-center text-ink-3">{t('layout.empty')}</p> : null}
    </div>
  );
}

function GridPanel({ id, poppedOut, editing }: { id: PanelId; poppedOut: boolean; editing: boolean }) {
  const { t } = useTranslation();
  const def = PANELS[id];
  const open = usePopouts((s) => s.open);
  const close = usePopouts((s) => s.close);
  const toggle = useLayout((s) => s.togglePanel);
  const title = t(def.title);
  const actions: ReactNode = (
    <>
      {poppedOut ? null : (
        <>
          {def.actions?.()}
          {pipSupported() ? (
            <IconAction label={t('layout.pip')} onClick={() => void open(id, title, 'pip')}>
              <PictureInPicture2 size={13} />
            </IconAction>
          ) : null}
          <IconAction label={t('layout.popout')} onClick={() => void open(id, title, 'window')}>
            <ExternalLink size={13} />
          </IconAction>
        </>
      )}
      {editing ? (
        <IconAction label={t('layout.hide')} onClick={() => toggle(id)}>
          <X size={13} />
        </IconAction>
      ) : null}
    </>
  );
  return (
    <Panel
      title={
        <span className={`inline-flex items-center gap-1 ${editing ? 'panel-drag cursor-move' : ''}`}>
          {editing ? <GripVertical size={12} className="text-ink-3" /> : null}
          {title}
        </span>
      }
      actions={actions}
      testId={`panel-${id}`}
      className={`h-full ${editing ? 'ring-1 ring-ink-3/40' : ''}`}
      bodyClassName={def.fill ? 'overflow-hidden' : ''}
    >
      {poppedOut ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-ink-3">
          {t('layout.poppedOut')}
          <button
            type="button"
            onClick={() => close(id)}
            className="inline-flex items-center gap-1 rounded bg-surface-2 px-2 py-1 text-ink-1"
          >
            <Minimize2 size={13} /> {t('layout.bringBack')}
          </button>
        </div>
      ) : (
        def.render()
      )}
    </Panel>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      onMouseDown={(e) => e.stopPropagation()}
      className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
    >
      {children}
    </button>
  );
}

function PopoutPortals() {
  const { t } = useTranslation();
  const windows = usePopouts((s) => s.windows);
  // Any change of theme or appearance reaches the pop-outs.
  const settings = useSettings();
  useEffect(() => {
    // After the app shell has applied the change to this document.
    const id = requestAnimationFrame(() => {
      for (const w of Object.values(windows)) if (w && !w.closed) syncTheme(w.document);
    });
    return () => cancelAnimationFrame(id);
  }, [windows, settings]);
  return (
    <>
      {(Object.entries(windows) as [PanelId, Window][]).map(([id, win]) => {
        const root = win.document.getElementById('popout-root');
        if (!root) return null;
        const def = PANELS[id];
        return createPortal(
          <div className="h-full bg-page p-1.5 text-ink-1">
            <Panel
              title={t(def.title)}
              actions={def.actions?.()}
              className="h-full"
              bodyClassName={def.fill ? 'overflow-hidden' : ''}
            >
              {def.render()}
            </Panel>
          </div>,
          root,
          id,
        );
      })}
    </>
  );
}
