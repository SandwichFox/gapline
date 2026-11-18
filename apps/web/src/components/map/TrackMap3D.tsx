// The track map in 3D, on Mapbox: Mapbox's map with terrain and buildings, the circuit drawn
// where it really is, and the cars moving on it, as dots or, close up, as 3D models in their
// teams' colours. Its cameras show the whole circuit, look down from above, or ride along with
// the selected car (heli, chase and the T-cam), and its light
// follows the sun at the circuit. The car models are drawn with three.js (car-layer.ts). Loaded
// only when someone switches the track map to 3D (mapbox-gl and three.js are large).

import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { interpolatePosSmooth, teamColor, type DriverRow } from '@gapline/core';
import { Car, Globe, Helicopter, Map as MapIcon, ScanEye, type LucideIcon } from 'lucide-react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Circuit, Geometry } from '../../lib/data/circuit';
import { bearingFor, geoProjector, lightAt, type CircuitGeo } from '../../lib/data/geo';
import { usePlaybackNow } from '../../lib/session/hooks';
import type { DesignId } from '../../lib/ui/designs';
import { MAP3D_VIEWS, useSettings, type Map3dView } from '../../lib/ui/settings';
import { carFrameClock, useSession } from '../../lib/session/store';
import { CarLayer, type CarPose, type HeroPose } from './car-layer';
import { steerAngle, type Metres } from './steering';
import { MiniMap } from './MiniMap';

/** Mapbox paints with plain CSS colours, not the theme's tokens. */
interface Look {
  /** Mapbox Standard's theme for the basemap. */
  theme: 'default' | 'faded' | 'monochrome';
  track: string;
  casing: string;
  casingOpacity: number;
  /** The road with its edges, in metres (the road itself is 15). */
  casingWidth: number;
  /** The start/finish line. */
  line: string;
  corner: string;
  cornerHalo: string;
}
/**
 * Each design's map, after its mockup: F1's grey road on the map as Mapbox draws it; Broadcast's
 * dark road with light edges on a monochrome map; Studio's light road with grey edges on a faded,
 * calmer one. The finish line is red in the newer designs, as on their 2D maps.
 */
const LOOKS: Record<DesignId, Look> = {
  f1: {
    theme: 'default',
    track: '#4a4d55',
    casing: '#e6e7e9',
    casingOpacity: 0.6,
    casingWidth: 19,
    line: '#ffffff',
    corner: '#ffffff',
    cornerHalo: '#e6e7e9',
  },
  broadcast: {
    theme: 'monochrome',
    track: '#2b2b35',
    casing: '#8a8a99',
    casingOpacity: 0.85,
    casingWidth: 19,
    line: '#e10600',
    corner: '#ffffff',
    cornerHalo: '#2b2b35',
  },
  studio: {
    theme: 'faded',
    track: '#ffffff',
    casing: '#6b665e',
    casingOpacity: 1,
    casingWidth: 25,
    line: '#e10600',
    corner: '#18171c',
    cornerHalo: '#ffffff',
  },
};
const STATUS: Record<string, string> = {
  sc: '#f59e0b',
  vsc: '#f59e0b',
  'vsc-ending': '#f59e0b',
  red: '#ef4444',
};
const YELLOW = '#facc15';

const STYLE = 'mapbox://styles/mapbox/standard';
/** How much the terrain's heights are exaggerated. */
const TERRAIN = 1.2;

/** How far the view may move past the circuit, as a share of its size; and how close it may get. */
const ROOM = 0.5;
const MAX_ZOOM = 19;
/** From this zoom on, the cars are 3D models (scripts/car-model.mjs) instead of dots. */
const CLOSE = 15.5;
/** The cars' layer, which the track's layers go below. */
const CARS = 'gl-cars';
/** The views that ride along with the selected car, and the ones whose camera sits in the car's wake. */
const DRIVER_VIEWS: readonly Map3dView[] = ['heli', 'chase', 'onboard'];
const RIDING: readonly Map3dView[] = ['chase', 'onboard'];
/** The views from inside the car: the selected car's code would sit in the picture. */
const INSIDE: readonly Map3dView[] = ['onboard'];
/**
 * Riding along, the camera comes far closer than anyone may zoom by hand: as close as Mapbox goes
 * (25.5), or it would hold the T-cam back, behind the car.
 */
const RIDE_ZOOM = 25.5;
/**
 * Where the chase camera sits: metres behind the car, metres above the ground, and how far it
 * tilts from looking straight down (Mapbox allows up to 85°). The onboard camera sits on the
 * car's T-cam, above the driver's head, as on the broadcast.
 */
const CHASE = { back: 12, up: 5, pitch: 72 };
const ONBOARD_PITCH = 84;
/** Mapbox's own vertical field of view and the wider one from inside the car, in degrees. */
const DEFAULT_FOV = 36.87;
const INSIDE_FOV = 60;
/** How close another car may come before it is hidden from inside the followed one, in metres. */
const OVERLAP_M = 6;
/** The most the cars grow so that the T-cam stays at its height on the car. */
const MAX_INSIDE_SCALE = 3;
const VIEW_ICON: Record<Map3dView, LucideIcon> = {
  global: Globe,
  top: MapIcon,
  heli: Helicopter,
  chase: Car,
  onboard: ScanEye,
};

/** Approximate a road width in metres in screen pixels at each zoom level. */
const roadWidth = (metres: number, latitude: number): mapboxgl.ExpressionSpecification => {
  const pixelsAtZero = (metres * 512) / (40_075_016 * Math.cos((latitude * Math.PI) / 180));
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    12,
    pixelsAtZero * 2 ** 12,
    22,
    pixelsAtZero * 2 ** 22,
  ];
};

/** The tyre compounds' colours, for the bands on the models' tyres (as --tyre-* in the styles). */
const TYRE: Record<string, string> = {
  SOFT: '#e8403a',
  MEDIUM: '#f5c518',
  HARD: '#ecebe6',
  INTERMEDIATE: '#3fb24a',
  WET: '#2f7fd6',
};

/** How much larger than life the models are drawn: small on the map, the cars would be lost. */
const modelScale = (zoom: number) => {
  // Zoom levels and scales between which it goes linearly; riding along, their real size.
  const stops: [number, number][] = [
    [CLOSE, 8],
    [17, 4],
    [MAX_ZOOM, 2],
    [20.5, 1],
  ];
  if (zoom <= stops[0]![0]) return stops[0]![1];
  for (let i = 1; i < stops.length; i++) {
    const [z1, s1] = stops[i]!;
    const [z0, s0] = stops[i - 1]!;
    if (zoom <= z1) return s0 + ((s1 - s0) * (zoom - z0)) / (z1 - z0);
  }
  return 1;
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
  const set = useSettings((s) => s.set);
  const chosenView = useSettings((s) => s.map3dView);
  // The views that follow a car show the whole circuit while nobody is selected.
  const view: Map3dView = DRIVER_VIEWS.includes(chosenView) && !selected ? 'global' : chosenView;
  const riding = RIDING.includes(view);
  const showCorners = useSettings((s) => s.mapCorners);
  const showCodes = useSettings((s) => s.mapCodes) && labels;
  const miniMap = useSettings((s) => s.map3dMiniMap) && DRIVER_VIEWS.includes(view);
  // The light: the sun's at the circuit at the session's time (checked each minute), or as chosen.
  const lightChoice = useSettings((s) => s.map3dLight);
  const playbackNow = usePlaybackNow(60_000);
  const light = lightChoice === 'realtime' ? lightAt(playbackNow, geo.origin) : lightChoice;
  const lightRef = useRef(light);
  lightRef.current = light;
  const look = LOOKS[useSettings((s) => s.design)] ?? LOOKS.f1;
  const lookRef = useRef(look);
  lookRef.current = look;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markers = useRef(new Map<string, { marker: mapboxgl.Marker; el: HTMLDivElement }>());
  /** The cars' team and tyre colours, for the 3D models. */
  const colours = useRef(new Map<string, { team: string; tyre: string }>());
  /** The 3D models, drawn with three.js. */
  const carLayer = useRef<CarLayer | null>(null);
  const [error, setError] = useState<string>();
  // The map whose style has loaded, anew with each style load: the circuit's layers go on with
  // each. It names the map, because a map made again (another circuit) renders once with the
  // old one's state before its own style has loaded, and Mapbox refuses layers until then.
  const [ready, setReady] = useState<{ map: mapboxgl.Map } | null>(null);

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
        fitBoundsOptions: { padding: 40, bearing: home.bearing, pitch: 52 },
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
      map.setTerrain({ source: 'mapbox-dem', exaggeration: TERRAIN });
      try {
        map.setConfigProperty('basemap', 'lightPreset', lightRef.current);
        map.setConfigProperty('basemap', 'theme', lookRef.current.theme);
      } catch {
        // a style without the setting
      }
      // The cars close up: three.js models in their teams' colours.
      if (!map.getLayer(CARS)) {
        const model = new URL(`${import.meta.env.BASE_URL}models/car.glb`, el.ownerDocument.location.href);
        const layer = new CarLayer(CARS, geo.origin, model.href);
        layer.setLight(lightRef.current);
        carLayer.current = layer;
        map.addLayer(layer);
      }
      setReady({ map });
    });
    // Close up, the models stand in for the dots (the codes stay).
    const zoomed = () => el.classList.toggle('gl-close', map.getZoom() >= CLOSE);
    map.on('zoom', zoomed);
    zoomed();
    return () => {
      for (const { marker } of placedMarkers.values()) marker.remove();
      placedMarkers.clear();
      mapRef.current = null;
      carLayer.current = null;
      setReady(null);
      map.remove();
    };
    // Recreating the map counts as another map load: only for another token or circuit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, home]);

  // The track, its status colour, yellow sectors and the line.
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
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
          'line-color': look.casing,
          'line-width': roadWidth(look.casingWidth, geo.origin[1]),
          'line-opacity': look.casingOpacity,
        },
      });
      map.addLayer({
        id: 'gl-track',
        type: 'line',
        slot: 'top',
        source: 'gl-track',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': look.track,
          'line-width': roadWidth(15, geo.origin[1]),
          'line-opacity': 1,
          'line-emissive-strength': 0.1,
        },
      });
      // The road must sit below the car models, which are installed when the style loads.
      map.moveLayer('gl-track-casing', CARS);
      map.moveLayer('gl-track', CARS);
    }
    map.setPaintProperty('gl-track', 'line-color', (status && STATUS[status]) || look.track);
    map.setPaintProperty('gl-track-casing', 'line-color', look.casing);
    map.setPaintProperty('gl-track-casing', 'line-opacity', look.casingOpacity);
    map.setPaintProperty('gl-track-casing', 'line-width', roadWidth(look.casingWidth, geo.origin[1]));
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
          'line-color': ['match', ['get', 'kind'], 'yellow', YELLOW, look.line],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['case', ['get', 'double'], 4, 2.5],
            17,
            ['case', ['get', 'double'], 14, 10],
          ],
          'line-opacity': 0.9,
          'line-emissive-strength': 1,
        },
      });
    }
    map.setPaintProperty('gl-marks', 'line-color', ['match', ['get', 'kind'], 'yellow', YELLOW, look.line]);
  }, [ready, track, lines, status, geo.origin, look]);

  // The corner numbers, beside the track as on the 2D map.
  const corners = useMemo((): FeatureCollection<Point> => {
    return {
      type: 'FeatureCollection',
      features: circuit.corners.map((c) => {
        // 25 m off the track, along the corner's outward angle (feed units are 1/10 m).
        const a = (c.angle * Math.PI) / 180;
        return {
          type: 'Feature',
          properties: { label: `${c.number}${c.letter ?? ''}` },
          geometry: {
            type: 'Point',
            coordinates: toLonLat(
              c.trackPosition.x + Math.cos(a) * 250,
              c.trackPosition.y + Math.sin(a) * 250,
            ),
          },
        };
      }),
    };
  }, [circuit.corners, toLonLat]);
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
    const source = map.getSource('gl-corners') as mapboxgl.GeoJSONSource | undefined;
    if (source) source.setData(corners);
    else {
      map.addSource('gl-corners', { type: 'geojson', data: corners });
      map.addLayer({
        id: 'gl-corners',
        type: 'symbol',
        slot: 'top',
        source: 'gl-corners',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 15],
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': look.corner,
          'text-halo-color': look.cornerHalo,
          'text-halo-width': 1.5,
          'text-emissive-strength': 1,
        },
      });
    }
    map.setLayoutProperty('gl-corners', 'visibility', showCorners ? 'visible' : 'none');
    map.setPaintProperty('gl-corners', 'text-color', look.corner);
    map.setPaintProperty('gl-corners', 'text-halo-color', look.cornerHalo);
  }, [ready, corners, showCorners, look]);

  // The basemap's theme, when the design changes.
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
    try {
      map.setConfigProperty('basemap', 'theme', look.theme);
    } catch {
      // a style without the setting
    }
  }, [ready, look]);

  // The light preset, as the sun moves or as chosen.
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
    try {
      map.setConfigProperty('basemap', 'lightPreset', light);
    } catch {
      // a style without the setting
    }
    carLayer.current?.setLight(light);
  }, [ready, light]);

  // Where each car was drawn last, for cameras that start from it.
  const lastAt = useRef(new Map<string, [number, number]>());

  // The camera: the whole circuit (tilted, or from straight above) or ready to follow the car.
  const firstView = useRef(true);
  const fit = (pitch: number, duration = 800) =>
    mapRef.current?.fitBounds(home.bounds, { padding: 40, bearing: home.bearing, pitch, duration });
  const viewKey = DRIVER_VIEWS.includes(view) ? `${view}:${selected}` : view;
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
    // Riding along, the camera is the car's: no dragging or zooming it away.
    for (const handler of [map.dragPan, map.dragRotate, map.scrollZoom, map.touchZoomRotate, map.keyboard])
      if (riding) handler.disable();
      else handler.enable();
    map.setMaxZoom(riding ? RIDE_ZOOM : MAX_ZOOM);
    // From inside the car the camera rides a metre above the road, and Mapbox lifts a camera it
    // finds below its terrain out of the car whenever the terrain's heights differ a little from
    // the ones the cars were placed by: inside the car, the ground is flat.
    const flat = INSIDE.includes(view);
    if (flat !== !map.getTerrain()) {
      map.setTerrain(flat ? null : { source: 'mapbox-dem', exaggeration: TERRAIN });
      carLayer.current?.resetGround();
    }
    // Inside the car the lens is wide, as on the broadcast's onboard cameras.
    map.setVerticalFieldOfView(flat ? INSIDE_FOV : DEFAULT_FOV);
    const instant = firstView.current;
    firstView.current = false;
    if (view === 'global') fit(52, instant ? 0 : 800);
    else if (view === 'top') fit(0, instant ? 0 : 800);
    else if (view === 'heli') {
      const at = selected ? lastAt.current.get(selected) : undefined;
      map.easeTo({ ...(at ? { center: at } : {}), zoom: 19, pitch: 55, duration: instant ? 0 : 800 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, viewKey]);
  useEffect(() => {
    firstView.current = true;
  }, [token, home]);

  // A marker per car: its team colour and code; clicking selects it.
  const cars = rows.filter((r) => !r.retired);
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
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
        el.innerHTML =
          '<span class="gl-car-dot"></span><span class="gl-car-label"><span class="gl-car-bar"></span>' +
          '<span class="gl-car-pos"></span><span class="gl-car-code"></span></span>';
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
      // Riding along, the selected car is the picture's subject (onboard, the camera sits in it):
      // its pill would only cover it.
      el.style.visibility = isSel && RIDING.includes(view) ? 'hidden' : '';
      el.style.zIndex = isSel ? '2' : '1';
      const colour = teamColor(r.color.slice(1));
      colours.current.set(r.num, { team: colour, tyre: TYRE[r.tyre.compound ?? ''] ?? '#5b5d63' });
      el.style.setProperty('--car', colour);
      const label = el.lastElementChild as HTMLElement;
      label.querySelector('.gl-car-pos')!.textContent = r.position ? String(r.position) : '';
      label.querySelector('.gl-car-code')!.textContent = r.tla;
      label.style.display = (showCodes && !r.inPit) || isSel ? '' : 'none';
    }
  });

  // Move the cars every frame, and keep the selected one in view when following.
  useEffect(() => {
    const map = ready?.map;
    if (!map || map !== mapRef.current) return;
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
    /** Metres east and north of the circuit's first point, for working out curves. */
    const metres = ([lon, lat]: [number, number]): Metres => [
      (lon - track[0]![0]) * cosLat * 111_320,
      (lat - track[0]![1]) * 111_320,
    ];
    // The followed car's front wheels' angle, eased like its heading.
    const steering = new Map<string, number>();
    const steerOf = (num: string, samples: Parameters<typeof interpolatePosSmooth>[0], ease: number) => {
      const pt = (dt: number) => {
        const q = interpolatePosSmooth(samples, renderT + dt);
        return q ? metres(place(q.x, q.y)) : undefined;
      };
      const [a, b, c] = [pt(-250), pt(0), pt(250)];
      const target = a && b && c ? steerAngle(a, b, c) : undefined;
      const was = steering.get(num) ?? 0;
      const steer = target === undefined ? was : was + (target - was) * ease;
      steering.set(num, steer);
      return steer;
    };
    let renderT = 0;
    let insideScale = 1;
    /** Moves the camera with the followed car: above it (heli), or in its wake (chase, onboard). */
    const camera = (at: [number, number], heading: number) => {
      if (view === 'heli') {
        if (!map.isMoving()) map.jumpTo({ center: at, bearing: heading });
        return;
      }
      if (!RIDING.includes(view)) return;
      const tcam = carLayer.current?.tcam ?? { x: -0.18, z: 1.16 };
      const inside = INSIDE.includes(view);
      const real = view === 'chase' ? CHASE : { back: -tcam.x, up: tcam.z + 0.04, pitch: ONBOARD_PITCH };
      // Mapbox keeps the camera at least as high as its distance to the centre at the closest
      // zoom; on the T-cam the cars grow as much as that lifts it, so it stays on the car.
      if (inside) {
        const fov = (map.getVerticalFieldOfView() * Math.PI) / 180;
        const toCentre = map.getCanvas().clientHeight / 2 / Math.tan(fov / 2);
        const metre = mapboxgl.MercatorCoordinate.fromLngLat(at).meterInMercatorCoordinateUnits();
        const lowest = toCentre / (512 * 2 ** RIDE_ZOOM) / metre;
        insideScale = Math.min(MAX_INSIDE_SCALE, Math.max(1, (lowest * 1.02) / real.up));
      }
      const k = inside ? insideScale : 1;
      const { back, up, pitch } = { ...real, back: real.back * k, up: real.up * k };
      const rad = (heading * Math.PI) / 180;
      const from: [number, number] = [
        at[0] - (Math.sin(rad) * back) / (111_320 * cosLat),
        at[1] - (Math.cos(rad) * back) / 111_320,
      ];
      const ground = map.queryTerrainElevation(at) ?? 0;
      const cam = map.getFreeCameraOptions();
      cam.position = mapboxgl.MercatorCoordinate.fromLngLat(from, ground + up);
      cam.setPitchBearing(pitch, heading);
      map.setFreeCameraOptions(cam);
    };
    let raf = 0;
    let modelsKey = '';
    const frame = (ts: number) => {
      raf = win.requestAnimationFrame(frame);
      const t = renderTime(ts);
      if (t === undefined) return;
      renderT = t;
      const { telemetry } = useSession.getState();
      const zoom = map.getZoom();
      const close = zoom >= CLOSE;
      // Close up most cars are out of view: only those in it (and just outside) are drawn.
      const seen = close ? map.getBounds() : null;
      const inView = (at: [number, number]) => {
        if (!seen) return true;
        const padX = (seen.getEast() - seen.getWest()) * 0.15;
        const padY = (seen.getNorth() - seen.getSouth()) * 0.15;
        return (
          at[0] > seen.getWest() - padX &&
          at[0] < seen.getEast() + padX &&
          at[1] > seen.getSouth() - padY &&
          at[1] < seen.getNorth() + padY
        );
      };
      const cars: CarPose[] = [];
      let hero: HeroPose | undefined;
      const nowMs = performance.now();
      // About a tenth of a second to settle on a new heading, whatever the frame rate.
      const ease = 1 - Math.exp(-(nowMs - last) / 100);
      last = nowMs;
      for (const [num, { marker, el }] of markers.current) {
        const samples = telemetry.pos.get(num) ?? [];
        const p = interpolatePosSmooth(samples, renderT);
        const at = p ? place(p.x, p.y) : undefined;
        const followed = num === selected && DRIVER_VIEWS.includes(view);
        if (at) lastAt.current.set(num, at);
        const ahead = () => {
          const q = interpolatePosSmooth(samples, renderT + 200);
          return q ? place(q.x, q.y) : undefined;
        };
        const heading = at && (close || followed) ? headingOf(num, at, ahead(), ease) : undefined;
        if (at && heading !== undefined && followed) camera(at, heading);
        const pose = at &&
          heading !== undefined && {
            at,
            heading,
            color: colours.current.get(num)?.team ?? '#ffffff',
            tyre: colours.current.get(num)?.tyre ?? '#5b5d63',
          };
        // The followed car steers: its own model, with the front wheels and steering wheel turning.
        if (pose && followed && (close || riding))
          hero = {
            ...pose,
            steer: steerOf(num, samples, ease),
          };
        else if (pose && close && inView(pose.at)) cars.push(pose);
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
      }
      // The positions are a few metres out at times: inside the car, one that seems to overlap it
      // would put the camera inside that car, so it is left out.
      if (hero && INSIDE.includes(view)) {
        const [hx, hy] = metres(hero.at);
        for (let i = cars.length - 1; i >= 0; i--) {
          const [x, y] = metres(cars[i]!.at);
          if (Math.hypot(x - hx, y - hy) < OVERLAP_M) cars.splice(i, 1);
        }
      }
      // The models only close up, and only when something moved: the same frame, no worker.
      const scale = INSIDE.includes(view) ? insideScale : riding ? 1 : modelScale(zoom);
      const key =
        close || hero
          ? `${scale}:${[...cars, ...(hero ? [hero] : [])]
              .map((c) => `${c.at.join()},${c.heading.toFixed(1)},${c.color},${c.tyre}`)
              .join()}:${hero?.steer.toFixed(3)}`
          : '';
      if (key !== modelsKey) {
        modelsKey = key;
        carLayer.current?.setCars(cars, scale, hero);
      }
    };
    raf = win.requestAnimationFrame(frame);
    return () => win.cancelAnimationFrame(raf);
  }, [ready, place, track, view, selected, riding]);

  const choose = (v: Map3dView) => {
    // Choosing the whole circuit again brings it back into view.
    if (v === view && (v === 'global' || v === 'top')) fit(v === 'global' ? 52 : 0);
    set({ map3dView: v });
  };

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
      {miniMap ? <MiniMap geometry={geometry} rows={rows} selected={selected} /> : null}
      <div
        role="group"
        aria-label={t('map.threeD.camera')}
        className="map-camera-controls absolute bottom-8 left-2 flex gap-0.5 rounded-full border border-white/12 bg-[rgb(14_14_20/0.8)] p-1 text-white shadow-xl backdrop-blur-md"
      >
        {MAP3D_VIEWS.map((v) => {
          const Icon = VIEW_ICON[v];
          const needsDriver = DRIVER_VIEWS.includes(v) && !selected;
          const label = t(`map.threeD.views.${v}`);
          return (
            <button
              key={v}
              type="button"
              data-testid={`map3d-view-${v}`}
              aria-pressed={view === v}
              aria-label={label}
              title={needsDriver ? `${label}: ${t('map.threeD.needsDriver')}` : label}
              disabled={needsDriver}
              onClick={() => choose(v)}
              className={`rounded-full p-1.5 transition-colors disabled:opacity-35 ${view === v ? 'bg-white text-black' : 'text-white/80 hover:bg-white/15 hover:text-white'}`}
            >
              <Icon size={14} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
