// The radar map (Leaflet, no token or WebGL needed): an Esri grey base map in the page's theme, every radar
// frame as its own layer so that playback only fades between loaded tiles, the place names above the
// rain, the circuit with rings every so many kilometres, and a line to the nearest rain.

import type { RadarFrame, RadarResponse } from '@gapline/core';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { clearClutter, destination, LEVEL_COLORS, tileUrl, type RainNearby } from '../../lib/data/radar';

const RINGS_KM = [10, 25, 50, 100];
const VIEWS = { circuit: 35, region: 140 } as const;
type View = keyof typeof VIEWS;
const RADAR_OPACITY = 0.8;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const BASE = { dark: 'World_Dark_Gray', light: 'World_Light_Gray' } as const;
const ATTRIBUTION =
  'Tiles &copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.rainviewer.com">RainViewer</a>';

/** Radar tiles drawn on a canvas, without the drizzle and clutter that would wash over the map. */
class RadarLayer extends L.GridLayer {
  constructor(
    private readonly url: (c: L.Coords) => string,
    options: L.GridLayerOptions,
  ) {
    super(options);
  }

  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 256, 256);
        try {
          const data = ctx.getImageData(0, 0, 256, 256);
          clearClutter(data.data);
          ctx.putImageData(data, 0, 0);
        } catch {
          // Unreadable tile (no CORS): drawn as it is.
        }
      }
      done(undefined, canvas);
    };
    img.onerror = () => done(new Error('radar tile'), canvas);
    img.src = this.url(coords);
    return canvas;
  }
}

export default function WeatherRadarMap({
  data,
  frames,
  frame,
  nearby,
  theme,
  onProgress,
}: {
  data: RadarResponse;
  frames: RadarFrame[];
  frame: RadarFrame;
  nearby?: RainNearby | null;
  theme: 'dark' | 'light';
  /** How many of the frames have their tiles in view loaded. */
  onProgress?: (loaded: number) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map>();
  const layers = useRef(new Map<string, RadarLayer>());
  const loaded = useRef(new Set<string>());
  const progress = useRef(onProgress);
  progress.current = onProgress;
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>('circuit');
  const place = data.place!;

  // The map, once per place.
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { minZoom: 4, maxZoom: 11, zoomSnap: 0.25, attributionControl: true });
    m.attributionControl.setPrefix(false);
    m.createPane('radar').style.zIndex = '300';
    const labels = m.createPane('labels');
    labels.style.zIndex = '350';
    labels.style.pointerEvents = 'none';
    m.fitBounds(L.latLng(place.lat, place.lon).toBounds(VIEWS.circuit * 2000));
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current);
    setMap(m);
    const frameLayers = layers.current;
    const frameLoaded = loaded.current;
    return () => {
      resize.disconnect();
      m.remove();
      frameLayers.clear();
      frameLoaded.clear();
      setMap(undefined);
    };
  }, [place.lat, place.lon]);

  // The base map and the place names, in the page's theme.
  useEffect(() => {
    if (!map) return;
    const base = L.tileLayer(`${ESRI}/${BASE[theme]}_Base/MapServer/tile/{z}/{y}/{x}`, {
      maxZoom: 16,
      attribution: ATTRIBUTION,
    }).addTo(map);
    const names = L.tileLayer(`${ESRI}/${BASE[theme]}_Reference/MapServer/tile/{z}/{y}/{x}`, {
      maxZoom: 16,
      pane: 'labels',
    }).addTo(map);
    base.on('tileerror', () => setFailed(true));
    return () => {
      base.remove();
      names.remove();
    };
  }, [map, theme]);

  // A layer per frame, loading in the background.
  const paths = frames.map((f) => f.path).join(' ');
  useEffect(() => {
    if (!map) return;
    const wanted = new Set(paths.split(' ').filter(Boolean));
    for (const [path, layer] of layers.current) {
      if (wanted.has(path)) continue;
      layer.remove();
      layers.current.delete(path);
      loaded.current.delete(path);
    }
    for (const path of wanted) {
      if (layers.current.has(path)) continue;
      const layer = new RadarLayer((c) => tileUrl(data.host, path, c.z, c.x, c.y), {
        pane: 'radar',
        tileSize: 256,
        maxNativeZoom: 7,
        maxZoom: 11,
        opacity: 0,
        className: 'radar-tile',
      });
      layer.on('loading', () => {
        loaded.current.delete(path);
        progress.current?.(loaded.current.size);
      });
      layer.on('load', () => {
        loaded.current.add(path);
        progress.current?.(loaded.current.size);
      });
      layer.on('tileerror', () => setFailed(true));
      layer.addTo(map);
      const el = layer.getContainer();
      if (el) {
        el.dataset.frame = path;
        el.style.transition = 'opacity 200ms linear';
      }
      layers.current.set(path, layer);
    }
    progress.current?.(loaded.current.size);
  }, [map, paths, data.host]);

  // Show the frame picked.
  useEffect(() => {
    for (const [path, layer] of layers.current) {
      const on = path === frame.path;
      layer.setOpacity(on ? RADAR_OPACITY : 0);
      const el = layer.getContainer();
      if (el) el.dataset.active = String(on);
    }
  }, [frame.path, paths, map]);

  // The circuit and distance rings.
  useEffect(() => {
    if (!map) return;
    const group = L.layerGroup().addTo(map);
    const ink = theme === 'dark' ? '#ffffff' : '#15151e';
    for (const km of RINGS_KM) {
      L.circle([place.lat, place.lon], {
        radius: km * 1000,
        color: ink,
        opacity: 0.35,
        weight: 1,
        dashArray: '3 5',
        fill: false,
        interactive: false,
      }).addTo(group);
      L.marker(destination(place.lat, place.lon, km, 0), {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'radar-ring-label',
          html: `${km} km`,
          iconSize: [44, 14],
          iconAnchor: [22, 7],
        }),
      }).addTo(group);
    }
    const line = place.path?.map(([lon, lat]) => L.latLng(lat, lon));
    if (line && line.length > 1) {
      L.polyline(line, { color: '#111827', weight: 6, opacity: 0.9, interactive: false }).addTo(group);
      L.polyline(line, { color: '#e10600', weight: 3, interactive: false }).addTo(group);
    }
    L.circleMarker([place.lat, place.lon], {
      radius: line && line.length > 1 ? 3 : 6,
      color: '#fff',
      weight: 2,
      fillColor: '#e10600',
      fillOpacity: 1,
      interactive: false,
    }).addTo(group);
    return () => {
      group.remove();
    };
  }, [map, place, theme]);

  // A line to the nearest rain.
  const near = nearby && !nearby.at ? nearby.nearest : undefined;
  useEffect(() => {
    if (!map || !near) return;
    const to = destination(place.lat, place.lon, near.km, near.bearing);
    const color = LEVEL_COLORS[near.intensity as 1];
    const group = L.layerGroup([
      L.polyline([[place.lat, place.lon], to], { color, weight: 2, dashArray: '6 4', interactive: false }),
      L.circleMarker(to, {
        radius: 5,
        color: '#fff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
        interactive: false,
      }),
    ]).addTo(map);
    return () => {
      group.remove();
    };
  }, [map, place.lat, place.lon, near?.km, near?.bearing, near?.intensity, near]);

  const show = (v: View) => {
    setView(v);
    map?.flyToBounds(L.latLng(place.lat, place.lon).toBounds(VIEWS[v] * 2000), { duration: 0.6 });
  };

  return (
    <>
      <div ref={box} className="radar-map absolute inset-0 isolate" data-testid="radar-map" />
      <div
        className="absolute top-2 right-2 z-[1000] flex gap-1 text-xs"
        role="group"
        aria-label={t('radar.view')}
      >
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button
            key={v}
            type="button"
            className="chip px-2.5 py-1 shadow"
            aria-pressed={view === v}
            onClick={() => show(v)}
          >
            {t(`radar.views.${v}`)}
          </button>
        ))}
      </div>
      {failed ? (
        <p className="absolute top-12 right-2 z-[1000] rounded bg-surface-1 px-2 py-1 text-xs shadow">
          {t('radar.tilesFailed')}
        </p>
      ) : null}
    </>
  );
}
