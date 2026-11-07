// The track map in 3D, on Mapbox: Mapbox's map with terrain and buildings, the circuit drawn
// where it really is, and the cars moving on it, as dots or, close up, as 3D models in their
// teams' colours. Loaded only when someone switches the track map to 3D (mapbox-gl is large).

import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { interpolatePosSmooth, teamColor, type DriverRow } from '@gapline/core';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Circuit, Geometry } from '../lib/circuit';
import { bearingFor, geoProjector, type CircuitGeo } from '../lib/geo';
import { useSettings } from '../lib/settings';
import { carFrameClock, useSession } from '../lib/store';

/** Mapbox paints with plain CSS colours, not the theme's tokens. */
const TRACK = '#e5e7eb';
const CASING = '#111827';
const STATUS: Record<string, string> = {
  sc: '#f59e0b',
  vsc: '#f59e0b',
  'vsc-ending': '#f59e0b',
  red: '#ef4444',
};
const YELLOW = '#facc15';

const STYLE = 'mapbox://styles/mapbox/standard';

/** How far the view may move past the circuit, as a share of its size; and how close it may get. */
const ROOM = 0.5;
const MAX_ZOOM = 19;
/** From this zoom on, the cars are 3D models (scripts/car-model.mjs) instead of dots. */
const CLOSE = 15.5;
/** The model's nose points along its x axis; the map turns it by the car's heading less this. */
const MODEL_HEADING = 90;

/** Close up the track line fades out, so that the road and the cars on it show (opacity by zoom). */
const fade = (to: number): mapboxgl.ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  CLOSE - 0.5,
  1,
  CLOSE + 0.5,
  to,
];

type CarPoint = Feature<Point, { num: string; color: string; rotation: [number, number, number] }>;
const noCars: FeatureCollection<Point> = { type: 'FeatureCollection', features: [] };

const dark = (doc: Document) => {
  const theme = doc.documentElement.getAttribute('data-theme');
  if (theme) return theme === 'dark';
  return doc.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches ?? true;
};

type Line = Feature<LineString, { kind: string; double?: boolean }>;

export default function TrackMap3D({
  token,
  circuit,
  geometry,
  geo,
  rows,
  selected,
  onSelect,
  status,
  yellow,
  labels = true,
}: {
  token: string;
  circuit: Circuit;
  geometry: Geometry;
  geo: CircuitGeo;
  rows: DriverRow[];
  selected: string | undefined;
  onSelect: (num: string | undefined) => void;
  /** The track status key (sc, vsc, red…), which colours the track. */
  status: string | undefined;
  /** Marshal sectors under yellow flags. */
  yellow: Map<number, string>;
  labels?: boolean;
}) {
  const { t } = useTranslation();
  const follow = useSettings((s) => s.map3dFollow);
  const set = useSettings((s) => s.set);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markers = useRef(new Map<string, { marker: mapboxgl.Marker; el: HTMLDivElement }>());
  /** The cars' team colours, for the 3D models. */
  const colours = useRef(new Map<string, string>());
  const [error, setError] = useState<string>();
  // Counts the styles loaded: the circuit's layers go on with each (0: none yet).
  const [ready, setReady] = useState(0);

  const toLonLat = useMemo(() => geoProjector(geo), [geo]);
  // Car positions, through the game's fit when they are in the game's frame.
  const place = useMemo(() => {
    const toCircuit = circuit.toCircuit;
    return toCircuit ? (x: number, y: number) => toLonLat(...toCircuit(x, y)) : toLonLat;
  }, [circuit, toLonLat]);
  const track = useMemo(() => circuit.x.map((x, i) => toLonLat(x, circuit.y[i]!)), [circuit, toLonLat]);
  const lines = useMemo((): FeatureCollection<LineString> => {
    const n = track.length;
    const features: Line[] = [];
    const span = (from: number, to: number) => {
      const out: [number, number][] = [];
      for (let k = from; ; k = (k + 1) % n) {
        out.push(track[k]!);
        if (k === to || out.length > n) break;
      }
      return out;
    };
    for (const [i, s] of geometry.sectorStarts.entries()) {
      const flag = yellow.get(s.number);
      if (!flag) continue;
      const next = geometry.sectorStarts[(i + 1) % geometry.sectorStarts.length]!.index;
      features.push({
        type: 'Feature',
        properties: { kind: 'yellow', double: flag === 'double' },
        geometry: { type: 'LineString', coordinates: span(s.index, next) },
      });
    }
    // The start/finish line: 14 m across the track at its first point.
    const [a, b] = [track[0]!, track[1 % n]!];
    const cos = Math.cos((a[1] * Math.PI) / 180);
    const dx = (b[0] - a[0]) * cos;
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const half = 7 / 111_320;
    const px = (-dy / len) * half;
    const py = (dx / len) * half;
    features.push({
      type: 'Feature',
      properties: { kind: 'line', double: false },
      geometry: {
        type: 'LineString',
        coordinates: [
          [a[0] + px / cos, a[1] + py],
          [a[0] - px / cos, a[1] - py],
        ],
      },
    });
    return { type: 'FeatureCollection', features };
  }, [track, geometry, yellow]);

  // The camera that shows the whole circuit, turned as on the 2D map.
  const home = useMemo(() => {
    const lons = track.map((p) => p[0]);
    const lats = track.map((p) => p[1]);
    const [w, s, e, n] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    // The view stays near the circuit: it can't be scrolled or zoomed out far past it.
    const room = Math.max(e - w, n - s) * ROOM;
    return {
      bounds: [
        [w, s],
        [e, n],
      ] as [[number, number], [number, number]],
      limits: [
        [w - room, s - room],
        [e + room, n + room],
      ] as [[number, number], [number, number]],
      bearing: bearingFor(geo, circuit.rotation),
    };
  }, [track, geo, circuit.rotation]);

  // The map itself, once per token and circuit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: el,
        accessToken: token,
        style: STYLE,
        bounds: home.bounds,
        maxBounds: home.limits,
        maxZoom: MAX_ZOOM,
        fitBoundsOptions: { padding: 40, bearing: home.bearing, pitch: 55 },
        attributionControl: true,
        cooperativeGestures: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    mapRef.current = map;
    const placedMarkers = markers.current;
    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('error', (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (status === 401 || status === 403) setError(t('map.threeD.tokenRejected'));
    });
    map.on('style.load', () => {
      if (!map.getSource('mapbox-dem'))
        map.addSource('mapbox-dem', {
          type: 'raster-dem',
          url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
          tileSize: 512,
          maxzoom: 14,
        });
      map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.2 });
      try {
        map.setConfigProperty('basemap', 'lightPreset', dark(el.ownerDocument) ? 'dusk' : 'day');
      } catch {
        // a style without the setting
      }
      // The cars close up: a body painted in the team's colour, and dark wheels.
      const models = new URL(`${import.meta.env.BASE_URL}models/`, el.ownerDocument.location.href);
      map.addModel('gl-car-body', new URL('car-body.glb', models).href);
      map.addModel('gl-car-wheels', new URL('car-wheels.glb', models).href);
      if (!map.getSource('gl-cars'))
        map.addSource('gl-cars', { type: 'geojson', data: noCars, dynamic: true });
      // Small on the map, the cars would be lost: larger the further out.
      const scale: mapboxgl.ExpressionSpecification = [
        'interpolate',
        ['linear'],
        ['zoom'],
        CLOSE,
        ['literal', [8, 8, 8]],
        17,
        ['literal', [4, 4, 4]],
        MAX_ZOOM,
        ['literal', [2, 2, 2]],
      ];
      for (const part of ['body', 'wheels'] as const)
        map.addLayer({
          id: `gl-car-${part}`,
          type: 'model',
          source: 'gl-cars',
          minzoom: CLOSE,
          slot: 'top',
          layout: { 'model-id': `gl-car-${part}` },
          paint: {
            'model-scale': scale,
            'model-rotation': ['array', 'number', 3, ['get', 'rotation']] as never,
            'model-cast-shadows': true,
            ...(part === 'body' ? { 'model-color': ['get', 'color'], 'model-color-mix-intensity': 1 } : {}),
          },
        });
      setReady((n) => n + 1);
    });
    // Close up, the models stand in for the dots (the codes stay).
    const zoomed = () => el.classList.toggle('gl-close', map.getZoom() >= CLOSE);
    map.on('zoom', zoomed);
    zoomed();
    return () => {
      for (const { marker } of placedMarkers.values()) marker.remove();
      placedMarkers.clear();
      mapRef.current = null;
      setReady(0);
      map.remove();
    };
    // Recreating the map counts as another map load: only for another token or circuit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, home]);

  // The track, its status colour, yellow sectors and the line.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const outline: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [...track, track[0]!] },
    };
    const trackSource = map.getSource('gl-track') as mapboxgl.GeoJSONSource | undefined;
    if (trackSource) trackSource.setData(outline);
    else {
      map.addSource('gl-track', { type: 'geojson', data: outline });
      map.addLayer({
        id: 'gl-track-casing',
        type: 'line',
        slot: 'top',
        source: 'gl-track',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': CASING,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 18],
          'line-opacity': fade(0),
        },
      });
      map.addLayer({
        id: 'gl-track',
        type: 'line',
        slot: 'top',
        source: 'gl-track',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': TRACK,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 8],
          'line-opacity': fade(0),
          'line-emissive-strength': 1,
        },
      });
    }
    map.setPaintProperty('gl-track', 'line-color', (status && STATUS[status]) || TRACK);
    const markSource = map.getSource('gl-marks') as mapboxgl.GeoJSONSource | undefined;
    if (markSource) markSource.setData(lines);
    else {
      map.addSource('gl-marks', { type: 'geojson', data: lines });
      map.addLayer({
        id: 'gl-marks',
        type: 'line',
        slot: 'top',
        source: 'gl-marks',
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'kind'], 'yellow', YELLOW, '#ffffff'],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['case', ['get', 'double'], 4, 2.5],
            17,
            ['case', ['get', 'double'], 14, 10],
          ],
          // Yellow flags and the line stay faintly in view.
          'line-opacity': fade(0.4),
          'line-emissive-strength': 1,
        },
      });
    }
  }, [ready, track, lines, status]);

  // A marker per car: its team colour and code; clicking selects it.
  const cars = rows.filter((r) => !r.retired);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const keep = new Set(cars.map((r) => r.num));
    for (const [num, m] of markers.current)
      if (!keep.has(num)) {
        m.marker.remove();
        markers.current.delete(num);
      }
    for (const r of cars) {
      let m = markers.current.get(r.num);
      if (!m) {
        const el = document.createElement('div');
        el.className = 'gl-car';
        el.setAttribute('data-testid', 'map3d-car');
        el.innerHTML = '<span class="gl-car-dot"></span><span class="gl-car-label"></span>';
        el.style.display = 'none';
        const marker = new mapboxgl.Marker({ element: el, anchor: 'center' });
        m = { marker, el };
        markers.current.set(r.num, m);
      }
      const isSel = selected === r.num;
      const { el } = m;
      el.onclick = (e) => {
        e.stopPropagation();
        onSelect(isSel ? undefined : r.num);
      };
      el.dataset.selected = isSel ? 'true' : 'false';
      el.style.opacity = r.inPit ? '0.5' : selected && !isSel ? '0.8' : '1';
      el.style.zIndex = isSel ? '2' : '1';
      const colour = teamColor(r.color.slice(1));
      colours.current.set(r.num, colour);
      el.style.setProperty('--car', colour);
      const label = el.lastElementChild as HTMLElement;
      label.textContent = r.tla;
      label.style.display = (labels && !r.inPit) || isSel ? '' : 'none';
    }
  });

  // Move the cars every frame, and keep the selected one in view when following.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const win = box.current?.ownerDocument.defaultView ?? window;
    const renderTime = carFrameClock();
    const placed = new Map<string, string>();
    // Which way the track runs at a place (degrees from north), to turn the cars' models.
    const cosLat = Math.cos((track[0]![1] * Math.PI) / 180);
    /** Which way the track runs nearest a place: for cars standing still. */
    const trackHeading = (at: [number, number]) => {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < track.length; i++) {
        const d = ((track[i]![0] - at[0]) * cosLat) ** 2 + (track[i]![1] - at[1]) ** 2;
        if (d < bestD) [best, bestD] = [i, d];
      }
      const a = track[best]!;
      const b = track[(best + 1) % track.length]!;
      return (Math.atan2((b[0] - a[0]) * cosLat, b[1] - a[1]) * 180) / Math.PI;
    };
    // Each car's heading (degrees from north), eased towards where it is going so that the models
    // turn smoothly rather than snapping with every wobble in the data.
    const headings = new Map<string, number>();
    let last = performance.now();
    const headingOf = (
      num: string,
      at: [number, number],
      ahead: [number, number] | undefined,
      ease: number,
    ) => {
      const de = ahead ? (ahead[0] - at[0]) * cosLat * 111_320 : 0;
      const dn = ahead ? (ahead[1] - at[1]) * 111_320 : 0;
      // Under half a metre in the next 200 ms: hardly moving, so along the track.
      const target = Math.hypot(de, dn) > 0.5 ? (Math.atan2(de, dn) * 180) / Math.PI : trackHeading(at);
      const was = headings.get(num);
      const turn = was === undefined ? 0 : ((target - was + 540) % 360) - 180;
      const deg = was === undefined ? target : was + turn * ease;
      headings.set(num, deg);
      return deg;
    };
    let raf = 0;
    let modelsKey = '';
    const frame = () => {
      raf = win.requestAnimationFrame(frame);
      const renderT = renderTime();
      if (renderT === undefined) return;
      const { telemetry } = useSession.getState();
      const close = map.getZoom() >= CLOSE;
      const cars: CarPoint[] = [];
      const nowMs = performance.now();
      // About a tenth of a second to settle on a new heading, whatever the frame rate.
      const ease = 1 - Math.exp(-(nowMs - last) / 100);
      last = nowMs;
      for (const [num, { marker, el }] of markers.current) {
        const samples = telemetry.pos.get(num) ?? [];
        const p = interpolatePosSmooth(samples, renderT);
        const at = p ? place(p.x, p.y) : undefined;
        const aheadOf = (from: typeof samples) => {
          const q = interpolatePosSmooth(from, renderT + 200);
          return q ? place(q.x, q.y) : undefined;
        };
        if (at && close)
          cars.push({
            type: 'Feature',
            properties: {
              num,
              color: colours.current.get(num) ?? '#ffffff',
              rotation: [
                0,
                0,
                (((headingOf(num, at, aheadOf(samples), ease) - MODEL_HEADING) % 360) + 360) % 360,
              ],
            },
            geometry: { type: 'Point', coordinates: at },
          });
        const key = at ? `${at[0].toFixed(7)},${at[1].toFixed(7)}` : '';
        if (key === placed.get(num)) continue;
        placed.set(num, key);
        if (!at) {
          el.style.display = 'none';
          continue;
        }
        marker.setLngLat(at);
        if (!marker.getElement().isConnected) marker.addTo(map);
        el.style.display = '';
        if (follow && num === selected && !map.isMoving()) map.setCenter(at);
      }
      // The models only close up, and only when something moved.
      const key = close ? cars.map((c) => `${c.properties.num}${c.geometry.coordinates.join()}`).join() : '';
      if (key !== modelsKey) {
        modelsKey = key;
        (map.getSource('gl-cars') as mapboxgl.GeoJSONSource | undefined)?.setData({
          type: 'FeatureCollection',
          features: cars,
        });
      }
    };
    raf = win.requestAnimationFrame(frame);
    return () => win.cancelAnimationFrame(raf);
  }, [ready, place, track, follow, selected]);

  const recentre = () =>
    mapRef.current?.fitBounds(home.bounds, { padding: 40, bearing: home.bearing, pitch: 55, duration: 800 });

  return (
    <div className="relative h-full min-h-[280px]" data-testid="track-map-3d">
      {/* Mapbox makes its container position: relative, so it can't be the absolute one. */}
      <div className="absolute inset-0">
        <div ref={box} className="size-full" />
      </div>
      {error ? (
        <p
          data-testid="map3d-error"
          className="absolute inset-x-2 top-12 rounded bg-surface-2/95 px-2 py-1 text-xs text-ink-1"
        >
          {t('map.threeD.failed', { reason: error })}
        </p>
      ) : null}
      <div className="absolute bottom-8 left-2 flex flex-wrap items-center gap-1 text-[0.6875rem]">
        <button
          type="button"
          aria-pressed={follow}
          data-testid="map3d-follow"
          disabled={!selected}
          title={selected ? undefined : t('map.threeD.followHint')}
          onClick={() => set({ map3dFollow: !follow })}
          className={`rounded px-1.5 py-0.5 font-semibold disabled:opacity-50 ${follow && selected ? 'bg-ink-1 text-surface-1' : 'bg-surface-2/90 text-ink-1 hover:bg-surface-3'}`}
        >
          {t('map.threeD.follow')}
        </button>
        <button
          type="button"
          onClick={recentre}
          className="rounded bg-surface-2/90 px-1.5 py-0.5 font-semibold text-ink-1 hover:bg-surface-3"
        >
          {t('map.threeD.recentre')}
        </button>
      </div>
    </div>
  );
}
