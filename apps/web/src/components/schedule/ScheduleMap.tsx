// The calendar's map, a globe on Mapbox Standard as the 3D track map: every weekend of the season as
// a dot where its circuit is, coloured by where it stands, and a flight around the globe down to the
// circuit picked, tilted over its terrain and buildings, lit as the track map's setting says. Loaded only where a Mapbox token is set (mapbox-gl
// is large).

import type { ScheduleRound } from '@gapline/core';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Globe } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lightAt, type LightPreset } from '../../lib/data/geo';
import type { RoundStatus } from '../../lib/data/schedule';
import { useSettings } from '../../lib/ui/settings';

const STYLE = 'mapbox://styles/mapbox/standard';

/** Close enough to see the circuit itself on the map. */
const CIRCUIT_ZOOM = 13.6;
/** Far enough out to see the globe whole. */
const GLOBE_ZOOM = 1.6;

/** The circuit's line: the accent red on a dark casing, as plain colours (Mapbox takes no CSS tokens). */
const LINE = '#e10600';
const CASING = '#111827';

/** The circuit's centreline as GeoJSON, empty for none. */
const lineOf = (path: [number, number][] | undefined): GeoJSON.FeatureCollection<GeoJSON.LineString> => ({
  type: 'FeatureCollection',
  features: path?.length
    ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }]
    : [],
});

/** How far the view tilts over a circuit, so that its terrain and buildings show in 3D. */
const CIRCUIT_PITCH = 55;

export default function ScheduleMap({
  token,
  rounds,
  status,
  selected,
  onSelect,
  padding,
}: {
  token: string;
  rounds: ScheduleRound[];
  status: (r: ScheduleRound) => RoundStatus;
  selected?: number;
  onSelect: (round: number) => void;
  /** Room the panels over the map take, so that the circuit lands in the open part. */
  padding: { top: number; bottom: number; left: number; right: number };
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<mapboxgl.Map>();
  // Whether the map has loaded once. Not map.loaded(), which is false whenever tiles are loading,
  // as they are during and after every flight.
  const [ready, setReady] = useState(false);
  const markers = useRef(new Map<number, { marker: mapboxgl.Marker; el: HTMLButtonElement }>());
  const select = useRef(onSelect);
  select.current = onSelect;
  const [error, setError] = useState<string>();
  const target = rounds.find((r) => r.round === selected);
  const lat = target?.lat;
  const lon = target?.lon;
  // The globe opens turned to the circuit picked, then flies down to it.
  const start = useRef<[number, number]>([lon ?? 10, lat ?? 25]);
  // The light at the circuit picked, as on the 3D track map: the sun's there now, or the one chosen.
  const lightChoice = useSettings((s) => s.map3dLight);
  const hour = Math.floor(Date.now() / 3600_000);
  const light: LightPreset =
    lightChoice === 'realtime' ? lightAt(hour * 3600_000, [lon ?? 0, lat ?? 0]) : lightChoice;
  const lightRef = useRef(light);
  lightRef.current = light;
  const path = target?.path;
  const pathRef = useRef(path);
  pathRef.current = path;

  // The map, once per token.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: el,
        accessToken: token,
        style: STYLE,
        center: start.current,
        zoom: GLOBE_ZOOM,
        projection: 'globe',
        attributionControl: true,
        cooperativeGestures: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setMap(map);
    map.once('load', () => setReady(true));
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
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
        map.setConfigProperty('basemap', 'lightPreset', lightRef.current);
      } catch {
        // a style without the setting
      }
      if (!map.getSource('circuit'))
        map.addSource('circuit', { type: 'geojson', data: lineOf(pathRef.current) });
      const paint = (color: string, width: number): mapboxgl.LayerSpecification['paint'] => ({
        'line-color': color,
        'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, width / 8, 16, width * 2],
        'line-emissive-strength': 1,
      });
      for (const [id, color, width] of [
        ['circuit-casing', CASING, 7],
        ['circuit-line', LINE, 4],
      ] as const)
        if (!map.getLayer(id))
          map.addLayer({
            id,
            type: 'line',
            source: 'circuit',
            slot: 'top',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: paint(color, width),
          });
    });
    map.on('error', (e) => {
      const code = (e.error as { status?: number } | undefined)?.status;
      if (code === 401 || code === 403) setError(t('map.threeD.tokenRejected'));
    });
    const placed = markers.current;
    return () => {
      for (const { marker } of placed.values()) marker.remove();
      placed.clear();
      map.remove();
      setMap(undefined);
      setReady(false);
    };
  }, [token, t]);

  useEffect(() => {
    if (!map || !ready) return;
    try {
      map.setConfigProperty('basemap', 'lightPreset', light);
    } catch {
      // a style without the setting
    }
  }, [map, ready, light]);

  // The circuit picked, drawn on the map.
  useEffect(() => {
    if (!map || !ready) return;
    const source = map.getSource('circuit') as mapboxgl.GeoJSONSource | undefined;
    source?.setData(lineOf(path));
  }, [map, ready, path]);

  // A dot per weekend.
  useEffect(() => {
    if (!map) return;
    const placed = markers.current;
    const keep = new Set<number>();
    for (const r of rounds) {
      if (r.lat === undefined || r.lon === undefined) continue;
      keep.add(r.round);
      let m = placed.get(r.round);
      if (!m) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'schedule-marker';
        // A button, not the image role Mapbox gives markers without one.
        el.setAttribute('role', 'button');
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          select.current(r.round);
        });
        const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat([r.lon, r.lat])
          .addTo(map);
        m = { marker, el };
        placed.set(r.round, m);
      }
      m.marker.setLngLat([r.lon, r.lat]);
      m.el.dataset.status = status(r);
      m.el.dataset.selected = String(r.round === selected);
      m.el.title = `${r.country} · ${r.name}`;
      m.el.setAttribute('aria-label', t('schedule.showRound', { name: r.name }));
    }
    for (const [round, { marker }] of placed)
      if (!keep.has(round)) {
        marker.remove();
        placed.delete(round);
      }
  }, [map, rounds, status, selected, t]);

  // Off to the circuit picked.
  const pad = JSON.stringify(padding);
  useEffect(() => {
    if (!map || !ready) return;
    const padding = JSON.parse(pad) as mapboxgl.PaddingOptions;
    const fly = () => {
      if (lat === undefined || lon === undefined) return;
      const view = { pitch: CIRCUIT_PITCH, bearing: -20, padding };
      // The whole circuit in view where its line is known; else close in on its point.
      const line = pathRef.current;
      const camera = line?.length
        ? map.cameraForBounds(
            line.reduce((b, p) => b.extend(p), new mapboxgl.LngLatBounds(line[0], line[0])),
            view,
          )
        : undefined;
      map.flyTo({
        center: [lon, lat],
        zoom: CIRCUIT_ZOOM,
        ...camera,
        ...view,
        speed: 1.6,
        curve: 1.6,
        essential: true,
      });
    };
    fly();
  }, [map, ready, lat, lon, pad]);

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" data-testid="schedule-map" />
      {map ? (
        <button
          type="button"
          title={t('schedule.showGlobe')}
          aria-label={t('schedule.showGlobe')}
          onClick={() =>
            map.flyTo({
              center: lon !== undefined && lat !== undefined ? [lon, lat] : map.getCenter(),
              zoom: GLOBE_ZOOM,
              pitch: 0,
              bearing: 0,
              padding: JSON.parse(pad) as mapboxgl.PaddingOptions,
              speed: 1.6,
              curve: 1.6,
              essential: true,
            })
          }
          className="absolute top-[5.25rem] right-2.5 grid size-[29px] place-items-center rounded-[4px] bg-white text-[#333] shadow-[0_0_0_2px_rgb(0_0_0/0.1)] hover:bg-[#f2f2f2]"
        >
          <Globe size={16} />
        </button>
      ) : null}
      {error ? (
        <p className="absolute inset-x-4 top-4 rounded-md bg-surface-1/90 px-3 py-2 text-sm text-s-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}
