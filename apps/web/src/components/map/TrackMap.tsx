import {
  interpolatePosSmooth,
  miniSectorLayout,
  selectDriverRows,
  selectYellowSectors,
  teamColor,
  trackStatusKey,
  type SegmentColor,
  type TrackZones,
} from '@gapline/core';
import { Maximize2, Minimize2, SlidersHorizontal } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useServerStatus } from '../../lib/data/api';
import {
  buildGeometry,
  crossMark,
  lapSpan,
  pathOf,
  sectorPaths,
  useSessionCircuit,
} from '../../lib/data/circuit';
import { useCircuitGeo } from '../../lib/data/geo';
import { isNewDesign } from '../../lib/ui/designs';
import { MAP3D_LIGHTS, useSettings } from '../../lib/ui/settings';
import { useTrackZones } from '../../lib/data/zones';
import { carFrameClock, useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { MapDriverOverlay } from './MapDriverOverlay';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { useHeadSlot } from '../ui/HeadTabs';
import { Empty, InPanelHead } from '../ui/Panel';

// mapbox-gl is large: it loads only once someone switches the map to 3D.
const TrackMap3D = lazy(() => import('./TrackMap3D'));

const SEGMENT_STROKE: Record<SegmentColor, string> = {
  purple: 'var(--t-purple)',
  green: 'var(--t-green)',
  yellow: 'var(--t-yellow)',
  pit: 'var(--t-pit)',
  none: 'var(--ink-3)',
};

/** The zones (DRS, Straight Mode), their detection points and the Overtake Mode's activation. */
const ZONE = 'var(--map-zone, #14b8a6)';
const DETECTION = 'var(--map-detection, #fb923c)';
const ACTIVATION = 'var(--map-activation, #38bdf8)';

const STATUS_STROKE: Record<string, string> = {
  sc: 'var(--s-serious)',
  vsc: 'var(--s-serious)',
  'vsc-ending': 'var(--s-serious)',
  red: 'var(--s-critical)',
};

/**
 * The circuit with the cars on it; `labels` names them, `highlight` (TLAs) draws them larger,
 * `zones` marks where the wings may open (DRS zones or Straight Mode, and their detection points).
 */
interface TrackMapProps {
  labels?: boolean;
  highlight?: string[];
  /** At most this many moves of the dots a second (the overlay: OBS's 30); every frame without. */
  maxFps?: number;
  zones?: boolean;
  /** Offers the 3D map and the enlarged view (the dashboard's panel; not the stream overlay). */
  allow3d?: boolean;
}

/**
 * The circuit with the cars on it. In the dashboard's panel (`allow3d`) it can also be enlarged to
 * fill the browser window, with the selected driver's data beside it (Escape goes back).
 */
export function TrackMap(props: TrackMapProps = {}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  // The Broadcast design has the map's controls in the panel's header, beside its title.
  const head = useHeadSlot();

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  if (!props.allow3d) return <TrackMapView {...props} />;
  const toggle = (
    <button
      type="button"
      data-testid={expanded ? 'map-collapse' : 'map-expand'}
      onClick={() => setExpanded(!expanded)}
      aria-label={t(expanded ? 'map.focus.collapse' : 'map.focus.expand')}
      title={t(expanded ? 'map.focus.collapse' : 'map.focus.expand')}
      className="px-1.5 py-0.5 text-ink-1 hover:bg-surface-3"
    >
      {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
    </button>
  );
  if (!expanded) return <TrackMapView {...props} extra={toggle} head={head} />;
  return (
    <>
      <Empty>
        <button type="button" onClick={() => setExpanded(false)} className="underline hover:text-ink-1">
          {t('map.focus.placeholder')}
        </button>
      </Empty>
      {createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('panels.map')}
          data-testid="map-expanded"
          className="map-expanded fixed inset-0 z-50 bg-page p-3"
        >
          <div className="map-expanded-surface relative size-full overflow-hidden rounded-panel border border-line bg-surface-1">
            <div className="absolute inset-0">
              <TrackMapView {...props} extra={toggle} />
            </div>
            <MapDriverOverlay rows={rows} selected={selected} onSelect={select} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function TrackMapView({
  labels = true,
  highlight = [],
  maxFps,
  zones: withZones = true,
  allow3d = false,
  extra,
  head,
}: TrackMapProps & {
  /** More map controls, beside the 2D/3D switch. */
  extra?: ReactNode;
  /** The panel's header, to put the controls in rather than over the map. */
  head?: HTMLElement | null;
}) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const capabilities = useSession((s) => s.capabilities);
  const info = state.topics.SessionInfo;
  const circuit = useSessionCircuit(info, state.topics.GameTrack);
  const geometry = useMemo(() => (circuit.data ? buildGeometry(circuit.data) : undefined), [circuit.data]);
  const sectors = useMemo(() => (geometry ? sectorPaths(geometry) : []), [geometry]);
  const zoneData = useTrackZones(info, withZones ? circuit.data : undefined);
  const showZones = useSettings((s) => s.mapZones);
  // The dashboard's panel lets the corner numbers and driver codes be hidden; elsewhere they show.
  const cornersSetting = useSettings((s) => s.mapCorners);
  const codesSetting = useSettings((s) => s.mapCodes);
  const showCorners = !allow3d || cornersSetting;
  const showCodes = labels && (!allow3d || codesSetting);
  // The newer designs' map, after their mockups: a wider band with a line down it, the zones dashed
  // along the line; in Broadcast, tags in the team's colour that keep clear of each other. In the
  // dashboard only: the stream overlay keeps its own look.
  const design = useSettings((st) => st.design);
  const tv = isNewDesign(design) && allow3d;
  // Broadcast puts the codes on tags in the team colour; Studio keeps them as text.
  const codeTags = tv && design === 'broadcast';
  const zones = withZones && geometry ? zoneData : undefined;
  const yellow = useMemo(() => selectYellowSectors(state), [state]);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const status = trackStatusKey(state.topics.TrackStatus?.Status);
  // The 3D map: with the server's Mapbox token, for circuits whose place on Earth is known.
  const token = useServerStatus().data?.mapboxToken ?? undefined;
  const want3d = useSettings((s) => s.map3d);
  const gameFit = state.topics.GameTrack?.Circuit;
  const geoKey = circuit.game ? (circuit.fitted ? gameFit?.Key : undefined) : info?.Meeting?.Circuit?.Key;
  const geoYear = circuit.game
    ? gameFit?.Year
    : info?.StartDate
      ? Number(info.StartDate.slice(0, 4))
      : undefined;
  const geo = useCircuitGeo(geoKey, geoYear, allow3d && Boolean(token));
  const can3d = allow3d && Boolean(token) && Boolean(geo.data);
  const show3d = can3d && want3d;
  // The selected driver's mini-sectors along the track, coloured as in the timing.
  const segments = rows.find((r) => r.num === selected)?.sectors.flatMap((sec) => sec.segments) ?? [];
  const miniSectors = useMemo(
    () =>
      geometry && segments.length
        ? miniSectorLayout(geometry.distance, segments.length, circuit.data?.miniSectorsIndexes)
        : undefined,
    [geometry, segments.length, circuit.data],
  );
  const dots = useRef(new Map<string, SVGGElement>());
  // Broadcast: each car's tag, moved above or below its dot to keep clear of the others.
  const tags = useRef(new Map<string, SVGGElement>());
  const svgRef = useRef<SVGSVGElement>(null);

  // Move car dots on every animation frame, interpolating just behind the newest samples.
  useEffect(() => {
    if (!geometry || show3d) return;
    // Use the window the map lives in, so a popped-out map keeps animating.
    const win = svgRef.current?.ownerDocument.defaultView ?? window;
    let raf = 0;
    let drawn = -Infinity;
    const placed = new WeakMap<SVGGElement, string>();
    const tagAt = new Map<string, number>();
    // What the tags are (shown or not, their size): placed again when it changes, even standing still.
    let tagsWere = '';
    const renderTime = carFrameClock();
    const frame = (ts: number) => {
      raf = win.requestAnimationFrame(frame);
      // Each move makes the page lay the map out again: no more often than asked.
      if (maxFps && ts - drawn < 1000 / maxFps - 2) return;
      drawn = ts;
      const renderT = renderTime(ts);
      if (renderT === undefined) return;
      const { telemetry } = useSession.getState();
      const where = new Map<string, [number, number]>();
      let moved = false;
      for (const [num, el] of dots.current) {
        const p = interpolatePosSmooth(telemetry.pos.get(num) ?? [], renderT);
        const [x, y] = p ? geometry.project(p.x, p.y) : [];
        if (p) where.set(num, [x!, y!]);
        // Only what changed: a paused replay or a car standing still costs nothing.
        const at = p ? `translate(${x!.toFixed(1)} ${y!.toFixed(1)})` : '';
        if (at === placed.get(el)) continue;
        moved = true;
        placed.set(el, at);
        el.style.display = at ? '' : 'none';
        if (at) el.setAttribute('transform', at);
      }
      if (codeTags) {
        let tagsNow = '';
        for (const [num, el] of tags.current)
          tagsNow += `${num}:${el.getAttribute('display')}:${el.dataset.h};`;
        if (moved || tagsNow !== tagsWere) placeTags(tags.current, where, tagAt);
        tagsWere = tagsNow;
      }
    };
    raf = win.requestAnimationFrame(frame);
    return () => win.cancelAnimationFrame(raf);
  }, [geometry, maxFps, show3d, codeTags]);

  // Game sessions: the map appears once the cars have driven most of a lap.
  if (circuit.game && !geometry) return <Empty>{t('game.learningTrack')}</Empty>;
  if (!info?.Meeting?.Circuit?.Key && !circuit.game) return <Empty>{t('map.unavailable')}</Empty>;
  if (circuit.isLoading) return <Empty>{t('common.loading')}</Empty>;
  if (!geometry) return <Empty>{t('map.unavailable')}</Empty>;

  const toggle3d = !allow3d ? null : head ? (
    <InPanelHead head={head}>
      <MapControls on={show3d} can3d={can3d} extra={extra} inHead />
    </InPanelHead>
  ) : (
    <MapControls on={show3d} can3d={can3d} extra={extra} />
  );
  if (show3d && circuit.data)
    return (
      <div className="relative h-full min-h-[280px]">
        {/* A failing 3D map stays in its panel: the 2D map is a click away on the toggle. */}
        <ErrorBoundary
          resetKey={circuit.data}
          fallback={(e) => (
            <Empty>
              <span data-testid="map3d-error">{t('map.threeD.failed', { reason: e.message })}</span>
            </Empty>
          )}
        >
          <Suspense fallback={<Empty>{t('common.loading')}</Empty>}>
            <TrackMap3D
              token={token!}
              circuit={circuit.data}
              geometry={geometry}
              geo={geo.data!}
              rows={rows}
              selected={selected}
              onSelect={select}
              status={status}
              yellow={yellow}
              labels={labels}
            />
          </Suspense>
        </ErrorBoundary>
        {toggle3d}
      </div>
    );

  const s = geometry.size;
  // A safety car, VSC or red flag colours the track; on Broadcast's wider band, its edges.
  const statusColor = status ? STATUS_STROKE[status] : undefined;
  const trackColor = (!tv && statusColor) || 'var(--map-track, var(--ink-3))';
  const casingColor = (tv && statusColor) || 'var(--map-casing, var(--surface-3))';
  const zoneBands = zones?.zones.map(([from, to], i) => (
    <path
      key={i}
      data-testid="map-zone"
      d={pathOf(lapSpan(geometry, from, to))}
      fill="none"
      stroke={ZONE}
      strokeOpacity={tv ? 0.9 : 0.75}
      strokeWidth={s * (tv ? 0.011 : 0.026)}
      strokeDasharray={tv ? `${s * 0.014} ${s * 0.011}` : undefined}
      strokeLinecap="butt"
    />
  ));
  const yellowSectors = [...yellow.keys()].sort((a, b) => a - b);

  return (
    <div className="relative h-full min-h-[280px]" data-testid="track-map">
      <svg
        viewBox={geometry.viewBox}
        className="absolute inset-0 size-full"
        role="img"
        aria-label={t('panels.map')}
      >
        {/* The track on a wider casing; the stream overlay restyles both (see .ov-map). */}
        <path
          className="map-casing"
          d={pathOf(geometry.track, true)}
          fill="none"
          stroke={casingColor}
          strokeWidth={s * (tv ? 0.034 : 0.022)}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {zones && showZones && !tv ? zoneBands : null}
        <path
          className="map-track"
          d={pathOf(geometry.track, true)}
          fill="none"
          stroke={trackColor}
          strokeWidth={s * (tv ? 0.017 : 0.009)}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {zones && showZones && tv ? zoneBands : null}
        {sectors
          .filter((sec) => yellow.has(sec.number))
          .map((sec) => (
            <path
              key={sec.number}
              d={pathOf(sec.points)}
              fill="none"
              stroke="var(--s-warning)"
              strokeWidth={s * (yellow.get(sec.number) === 'double' ? 0.016 : 0.012) * (tv ? 3 : 1)}
              strokeOpacity={tv ? 0.55 : 1}
              strokeLinecap="round"
            >
              <title>{t('map.yellowSector', { n: sec.number })}</title>
            </path>
          ))}
        {miniSectors?.ranges.map(([from, to], i) => {
          const color = segments[i] ?? 'none';
          return (
            <path
              key={i}
              data-testid="mini-sector"
              data-status={color}
              d={pathOf(geometry.track.slice(from, to + 1))}
              fill="none"
              stroke={SEGMENT_STROKE[color]}
              strokeOpacity={color === 'none' ? 0.6 : 1}
              strokeWidth={s * (tv ? 0.017 : 0.009)}
              strokeDasharray={color === 'none' ? `${s * 0.008} ${s * 0.01}` : undefined}
              strokeLinecap="butt"
            />
          );
        })}
        <line
          data-testid="sf-marker"
          x1={geometry.startFinish[0][0]}
          y1={geometry.startFinish[0][1]}
          x2={geometry.startFinish[1][0]}
          y2={geometry.startFinish[1][1]}
          stroke={tv ? 'var(--accent)' : 'var(--ink-1)'}
          strokeWidth={s * 0.007}
        >
          <title>{t('map.startFinish')}</title>
        </line>
        {zones && showZones
          ? [
              ...zones.detection.map((f) => ({ f, kind: 'detection' as const })),
              ...zones.activation.map((f) => ({ f, kind: 'activation' as const })),
            ].map(({ f, kind }, i) => {
              const [a, b] = crossMark(geometry, f, s * (tv ? 0.034 : 0.022));
              return (
                <line
                  key={`${kind}${i}`}
                  data-testid={`map-${kind}`}
                  x1={a[0]}
                  y1={a[1]}
                  x2={b[0]}
                  y2={b[1]}
                  stroke={kind === 'detection' ? DETECTION : ACTIVATION}
                  strokeWidth={s * 0.008}
                  strokeLinecap="round"
                >
                  <title>{t(`map.zones.${kind}`)}</title>
                </line>
              );
            })
          : null}
        {(showCorners ? geometry.corners : []).map((c) => (
          <text
            key={c.label}
            className="map-corner"
            x={c.x}
            y={c.y}
            fontSize={s * 0.026}
            fill="var(--ink-3)"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {c.label}
          </text>
        ))}
      </svg>
      {/* The cars on a layer of their own, so that moving them repaints only them, not the track. */}
      <svg
        viewBox={geometry.viewBox}
        className="pointer-events-none absolute inset-0 size-full will-change-transform"
        aria-hidden
      >
        {rows
          .filter((r) => !r.retired)
          .map((r) => {
            const isSel = selected === r.num;
            const radius = s * (isSel || highlight.includes(r.tla) ? 0.016 : 0.012) * (tv ? 1.25 : 1);
            // Cars in the pits stand in a crowd: their names would only pile up.
            const coded = (showCodes && !r.inPit) || isSel;
            const tagW = s * (isSel ? 0.088 : 0.076);
            const tagH = s * (isSel ? 0.04 : 0.034);
            return (
              <g
                key={r.num}
                ref={(el) => {
                  if (el) dots.current.set(r.num, el);
                  else dots.current.delete(r.num);
                }}
                style={{ display: 'none', cursor: 'pointer', pointerEvents: 'auto' }}
                opacity={r.inPit ? 0.5 : selected && !isSel ? 0.75 : 1}
                onClick={() => select(isSel ? undefined : r.num)}
              >
                <circle r={radius * 2} fill="transparent" />
                <circle
                  r={radius}
                  fill={teamColor(r.color.slice(1))}
                  stroke={
                    tv ? (isSel ? 'var(--ink-1)' : 'var(--map-dot-outline, #0b0b0f)') : 'var(--surface-1)'
                  }
                  strokeWidth={s * (tv && isSel ? 0.006 : 0.004)}
                />
                {codeTags ? (
                  <g
                    ref={(el) => {
                      if (el) tags.current.set(r.num, el);
                      else tags.current.delete(r.num);
                    }}
                    className="map-tag"
                    display={coded ? undefined : 'none'}
                    data-w={tagW}
                    data-h={tagH}
                    data-r={radius}
                    transform={`translate(0 ${-(radius + s * 0.008 + tagH / 2)})`}
                  >
                    <rect
                      x={-tagW / 2}
                      y={-tagH / 2}
                      width={tagW}
                      height={tagH}
                      rx={s * 0.006}
                      fill={teamColor(r.color.slice(1))}
                    />
                    <text
                      y={s * 0.001}
                      fontSize={s * (isSel ? 0.029 : 0.025)}
                      fontWeight={800}
                      fill="#0b0b0f"
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {r.tla}
                    </text>
                  </g>
                ) : (
                  <text
                    display={coded ? undefined : 'none'}
                    x={radius * 1.4}
                    y={-radius * 1.2}
                    fontSize={s * (isSel ? 0.032 : 0.026)}
                    fontWeight={700}
                    fill="var(--ink-1)"
                    stroke="var(--surface-1)"
                    strokeWidth={s * 0.006}
                    paintOrder="stroke"
                  >
                    {r.tla}
                  </text>
                )}
              </g>
            );
          })}
      </svg>
      {miniSectors ? (
        <div
          data-testid="mini-sector-legend"
          className="absolute top-2 left-2 flex items-center gap-2 rounded bg-surface-2/90 px-2 py-1 text-[0.6875rem] text-ink-2"
        >
          <span className="font-semibold text-ink-1">{rows.find((r) => r.num === selected)?.tla}</span>
          {(['purple', 'green', 'yellow'] as const).map((c) => (
            <span key={c} className="inline-flex items-center gap-1">
              <span className="h-1 w-3 rounded-sm" style={{ background: SEGMENT_STROKE[c] }} />
              {t(`map.mini.${c}`)}
            </span>
          ))}
          {miniSectors.kind === 'exact' ? null : (
            <span className="text-ink-3" title={t('map.miniApproxTitle')}>
              {t('map.miniApprox')}
            </span>
          )}
        </div>
      ) : null}
      {(zones && (zones.zones.length || zones.detection.length)) || (tv && yellowSectors.length) ? (
        <ZoneLegend zones={zones} shown={showZones} tv={tv} yellow={tv ? yellowSectors : []} />
      ) : null}
      {toggle3d}
      {capabilities && !capabilities.positions ? (
        <p className="map-hint absolute inset-x-2 bottom-2 rounded bg-surface-2/90 px-2 py-1 text-xs text-ink-2">
          {t('map.noPositions')}
        </p>
      ) : null}
    </div>
  );
}

/** Switches the track map between 2D and 3D, with the map's options and any `extra` controls beside. */
function MapControls({
  on,
  can3d,
  extra,
  inHead = false,
}: {
  on: boolean;
  can3d: boolean;
  extra?: ReactNode;
  inHead?: boolean;
}) {
  const { t } = useTranslation();
  const set = useSettings((s) => s.set);
  return (
    <div
      className={
        inHead
          ? 'map-controls-head relative'
          : `map-controls absolute top-2 ${on ? 'right-12' : 'right-2'} z-10`
      }
    >
      <div
        role="group"
        aria-label={t('map.threeD.view')}
        className="flex overflow-hidden rounded bg-surface-2/90 text-[0.6875rem] font-semibold"
      >
        {can3d ? (
          <span className="map-3d-seg flex">
            {([false, true] as const).map((three) => (
              <button
                key={String(three)}
                type="button"
                aria-pressed={on === three}
                data-testid={three ? 'map-3d-on' : 'map-3d-off'}
                onClick={() => set({ map3d: three })}
                className={`px-2 py-0.5 ${on === three ? 'bg-ink-1 text-surface-1' : 'text-ink-1 hover:bg-surface-3'}`}
              >
                {three ? '3D' : '2D'}
              </button>
            ))}
          </span>
        ) : null}
        <MapOptions three={on} />
        {extra}
      </div>
    </div>
  );
}

/** The map's options: corner numbers, driver codes and, in 3D, the light and the mini map. */
function MapOptions({ three }: { three: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const settings = useSettings();
  useEffect(() => {
    if (!open) return;
    const doc = box.current?.ownerDocument ?? document;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    doc.addEventListener('mousedown', away);
    doc.addEventListener('keydown', onKey, true);
    return () => {
      doc.removeEventListener('mousedown', away);
      doc.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  const check = (key: 'mapCorners' | 'mapCodes' | 'map3dMiniMap', label: string) => (
    <label className="flex cursor-pointer items-center gap-2 py-0.5">
      <input
        type="checkbox"
        data-testid={`map-option-${key}`}
        checked={settings[key]}
        onChange={(e) => settings.set({ [key]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <span ref={box} className="flex">
      <button
        type="button"
        data-testid="map-options"
        aria-expanded={open}
        aria-label={t('map.options.title')}
        title={t('map.options.title')}
        onClick={() => setOpen(!open)}
        className={`px-1.5 py-0.5 ${open ? 'bg-surface-3' : ''} text-ink-1 hover:bg-surface-3`}
      >
        <SlidersHorizontal size={13} />
      </button>
      {open ? (
        <div
          data-testid="map-options-menu"
          className="absolute top-full right-0 mt-1 w-56 rounded-lg border border-line bg-surface-1/95 p-2.5 text-xs font-normal text-ink-1 shadow-lg backdrop-blur-sm"
        >
          {three ? (
            <>
              <p className="mb-1 text-[0.625rem] font-semibold tracking-wide text-ink-3 uppercase">
                {t('map.options.light')}
              </p>
              <div role="group" aria-label={t('map.options.light')} className="mb-2 flex flex-wrap gap-1">
                {MAP3D_LIGHTS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    data-testid={`map-light-${l}`}
                    aria-pressed={settings.map3dLight === l}
                    onClick={() => settings.set({ map3dLight: l })}
                    className={`rounded px-1.5 py-0.5 font-semibold ${settings.map3dLight === l ? 'bg-ink-1 text-surface-1' : 'bg-surface-2 hover:bg-surface-3'}`}
                  >
                    {t(`map.options.lights.${l}`)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {check('mapCorners', t('map.options.corners'))}
          {check('mapCodes', t('map.options.codes'))}
          {three ? check('map3dMiniMap', t('map.options.miniMap')) : null}
        </div>
      ) : null}
    </span>
  );
}

/** What the zone marks are, and a switch to hide them; published ones are marked approximate. */
function ZoneLegend({
  zones,
  shown,
  tv = false,
  yellow = [],
}: {
  zones?: TrackZones;
  shown: boolean;
  /** The Broadcast design's: plain at the bottom left, the zones' swatch dashed as on the map. */
  tv?: boolean;
  /** Marshal sectors under a yellow flag. */
  yellow?: number[];
}) {
  const { t } = useTranslation();
  const set = useSettings((s) => s.set);
  const zoneLabel = t(zones && zones.kind !== 'drs' ? 'map.zones.straight' : 'map.zones.drs');
  return (
    <div
      data-testid="map-zone-legend"
      className={
        tv
          ? 'map-zone-legend absolute bottom-2.5 left-4 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-x-3 gap-y-1 text-[0.71875rem] text-ink-3'
          : 'map-zone-legend absolute right-2 bottom-2 flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-end gap-x-2.5 gap-y-1 rounded bg-surface-2/90 px-2 py-1 text-[0.6875rem] text-ink-2'
      }
    >
      {zones && shown ? (
        <>
          {zones.zones.length ? (
            <span className="inline-flex items-center gap-1">
              <span
                className={tv ? 'h-[3px] w-3.5' : 'h-1.5 w-3 rounded-sm'}
                style={{
                  background: tv
                    ? `repeating-linear-gradient(90deg, ${ZONE} 0 5px, transparent 5px 8px)`
                    : ZONE,
                }}
              />
              {zoneLabel}
            </span>
          ) : null}
          {zones.detection.length ? (
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-0.5 rounded-sm" style={{ background: DETECTION }} />
              {t('map.zones.detection')}
            </span>
          ) : null}
          {zones.activation.length ? (
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-0.5 rounded-sm" style={{ background: ACTIVATION }} />
              {t('map.zones.activation')}
            </span>
          ) : null}
          {zones.source === 'published' ? (
            <span className="text-ink-3" title={t('map.zones.approxTitle', { note: zones.note ?? '' })}>
              {t('map.miniApprox')}
            </span>
          ) : null}
        </>
      ) : null}
      {yellow.map((n) => (
        <span key={n} className="inline-flex items-center gap-1" data-testid="map-yellow-legend">
          <span className="h-[3px] w-3.5" style={{ background: 'var(--s-warning)' }} />
          {t('map.yellowSector', { n })}
        </span>
      ))}
      {zones && (zones.zones.length || zones.detection.length) ? (
        <button
          type="button"
          aria-pressed={shown}
          data-testid="map-zones-toggle"
          onClick={() => set({ mapZones: !shown })}
          className={
            tv
              ? 'rounded px-1 font-semibold text-ink-2 hover:text-ink-1'
              : 'rounded px-1 font-semibold text-ink-1 hover:bg-surface-3'
          }
        >
          {shown ? t('map.zones.hide') : t('map.zones.show', { what: zoneLabel })}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Puts each car's tag above its dot, or below it, or a step further out, wherever it clears the tags
 * placed before it (the cars in race order); a tag that fits nowhere is hidden. A tag stays on its
 * side while that is clear, so it doesn't flip back and forth as cars pass.
 */
function placeTags(
  tags: Map<string, SVGGElement>,
  where: Map<string, [number, number]>,
  last: Map<string, number>,
) {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  for (const [num, el] of tags) {
    const at = where.get(num);
    if (!at || el.getAttribute('display') === 'none') {
      last.delete(num);
      continue;
    }
    const w = Number(el.dataset.w);
    const h = Number(el.dataset.h);
    const r = Number(el.dataset.r);
    const near = r + h * 0.25 + h / 2;
    const options = [-near, near, -near - h * 1.1, near + h * 1.1];
    const before = last.get(num);
    if (before !== undefined) options.unshift(before);
    const dy = options.find(
      (d) =>
        !placed.some(
          (p) => Math.abs(p.x - at[0]) < (p.w + w) / 2 && Math.abs(p.y - (at[1] + d)) < (p.h + h) / 2,
        ),
    );
    el.style.visibility = dy === undefined ? 'hidden' : '';
    if (dy === undefined) {
      last.delete(num);
      continue;
    }
    placed.push({ x: at[0], y: at[1] + dy, w, h });
    const transform = `translate(0 ${dy.toFixed(1)})`;
    if (el.getAttribute('transform') !== transform) el.setAttribute('transform', transform);
    last.set(num, dy);
  }
}
