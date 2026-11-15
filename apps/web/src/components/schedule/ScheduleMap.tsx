// The calendar's map, a globe on Mapbox Standard as the 3D track map: every weekend of the season as
// a dot where its circuit is, coloured by where it stands, and a flight around the globe down to the
// circuit picked, tilted over its terrain and buildings, lit as the track map's setting says. Once
// there, a car laps the circuit with a trail behind it, and on request the camera rides along for a
// lap. Seen whole, the globe turns slowly. Loaded only where a Mapbox token is set (mapbox-gl is large).

import type { ScheduleRound } from '@gapline/core';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Globe, Play, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lightAt, type LightPreset } from '../../lib/data/geo';
import { headingAt, pointAt, stretch, trackLap, turnTowards } from '../../lib/data/track-drive';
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

/** The car going round, seen from above: a lap in about 20 s on a 5 km circuit. */
const LAP_SPEED = 260;
/** Riding along: about 330 km/h, close behind and low over the track. */
const RIDE_SPEED = 92;
const RIDE_ZOOM = 16.8;
const RIDE_PITCH = 64;
/** How long the camera takes to get behind the car before it sets off. */
const RIDE_EASE = 1600;
/** Seen whole, the globe turns slowly on its own: once round in two minutes. */
const SPIN_DEGREES_PER_SECOND = 3;
/** Out this far, the view counts as the globe seen whole. */
const SPIN_ZOOM = 3;
/** The car shows only this close in, where the circuit itself is in view. */
const CAR_ZOOM = 11;

const NO_TRAIL: GeoJSON.Feature<GeoJSON.LineString> = {
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates: [] },
};

/**
 * Maps already removed. The map's own effect comes first, so on leaving the page its cleanup has
 * removed the map before the later effects clean up, and a removed map throws on most calls.
 */
const removed = new WeakSet<mapboxgl.Map>();

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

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
  const reduced = useReducedMotion();
  // Riding along for a lap, and the flight back out to the whole circuit once it is done.
  const [riding, setRiding] = useState(false);
  const ridingRef = useRef(false);
  ridingRef.current = riding;
  const ride = (on: boolean) => {
    ridingRef.current = on;
    setRiding(on);
  };
  const rideRef = useRef(ride);
  rideRef.current = ride;
  const flyHome = useRef<() => void>(() => {});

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
      // The car's trail: fading in from behind up to the car.
      if (!map.getSource('circuit-trail'))
        map.addSource('circuit-trail', { type: 'geojson', data: NO_TRAIL, lineMetrics: true });
      if (!map.getLayer('circuit-trail'))
        map.addLayer({
          id: 'circuit-trail',
          type: 'line',
          source: 'circuit-trail',
          slot: 'top',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-width': ['interpolate', ['exponential', 2], ['zoom'], 10, 1, 16, 9],
            'line-emissive-strength': 1,
            'line-gradient': [
              'interpolate',
              ['linear'],
              ['line-progress'],
              0,
              'rgba(255,255,255,0)',
              0.7,
              'rgba(255,214,210,0.75)',
              1,
              '#ffffff',
            ],
          },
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
      removed.add(map);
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
    flyHome.current = fly;
    rideRef.current(false);
    fly();
  }, [map, ready, lat, lon, pad]);

  // A car round the circuit picked, from its start line, and the camera behind it when riding along.
  useEffect(() => {
    if (!map || !ready) return;
    const trail = map.getSource('circuit-trail') as mapboxgl.GeoJSONSource | undefined;
    const lap = reduced ? undefined : trackLap(path);
    if (!lap || !trail) return;
    const el = document.createElement('div');
    el.className = 'schedule-car';
    el.setAttribute('aria-hidden', 'true');
    const car = new mapboxgl.Marker({ element: el, anchor: 'center', pitchAlignment: 'map' })
      .setLngLat(lap.points[0]!)
      .addTo(map);
    let d = 0;
    let last = performance.now();
    let shown = true;
    let rideFrom: number | undefined;
    let rideStart = 0;
    let bearing = 0;
    let frame = 0;
    let ticks = 0;
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      frame = requestAnimationFrame(tick);
      const ride = ridingRef.current;
      if (ride && rideFrom === undefined) {
        // Behind the car where it is, then off.
        rideFrom = d;
        rideStart = now;
        bearing = headingAt(lap, d);
        map.easeTo({
          center: pointAt(lap, d),
          zoom: RIDE_ZOOM,
          pitch: RIDE_PITCH,
          bearing,
          padding: { top: 0, bottom: 0, left: 0, right: 0 },
          duration: RIDE_EASE,
          essential: true,
        });
      } else if (!ride && rideFrom !== undefined) rideFrom = undefined;
      const moving = rideFrom === undefined || now - rideStart > RIDE_EASE;
      if (moving) d += dt * (rideFrom === undefined ? LAP_SPEED : RIDE_SPEED);
      const pos = pointAt(lap, d);
      if (rideFrom !== undefined && moving) {
        if (d - rideFrom >= lap.length) {
          // A lap done: back out to the whole circuit.
          rideFrom = undefined;
          rideRef.current(false);
          flyHome.current();
        } else {
          bearing = turnTowards(bearing, headingAt(lap, d, 90), 1 - Math.exp(-dt / 0.45));
          map.jumpTo({ center: pos, bearing, zoom: RIDE_ZOOM, pitch: RIDE_PITCH });
        }
      }
      const show = map.getZoom() >= CAR_ZOOM;
      if (show !== shown) {
        shown = show;
        el.style.display = show ? '' : 'none';
        if (!show) trail.setData(NO_TRAIL);
      }
      if (!show) return;
      car.setLngLat(pos);
      // The trail every other frame: plenty for the eye, half the work. Counted here, not by the
      // frame's id, which Mapbox's own frames in between can keep odd for good.
      if (++ticks % 2 === 0) {
        const back = rideFrom === undefined ? lap.length * 0.14 : 220;
        trail.setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: stretch(lap, d, back) },
        });
      }
    };
    frame = requestAnimationFrame(tick);
    // Taking the map in hand ends the ride where it is.
    const takeOver = (e: { originalEvent?: unknown }) => {
      if (!e.originalEvent || !ridingRef.current) return;
      rideRef.current(false);
    };
    map.on('dragstart', takeOver);
    map.on('wheel', takeOver);
    map.on('touchstart', takeOver);
    return () => {
      cancelAnimationFrame(frame);
      car.remove();
      map.off('dragstart', takeOver);
      map.off('wheel', takeOver);
      map.off('touchstart', takeOver);
      if (!removed.has(map) && map.getSource('circuit-trail')) trail.setData(NO_TRAIL);
    };
  }, [map, ready, path, reduced]);

  // The globe seen whole turns slowly eastward, the way the Earth does, until someone takes hold of
  // it or a flight sets off; it picks up again once the map is let go out there.
  useEffect(() => {
    if (!map || !ready || reduced) return;
    let held = false;
    let next = 0;
    const spin = () => {
      next = 0;
      // A flight, or someone's hand, has the map: leave it be.
      if (held || map.isMoving() || map.getZoom() > SPIN_ZOOM) return;
      const center = map.getCenter();
      center.lng -= SPIN_DEGREES_PER_SECOND;
      map.easeTo({ center, duration: 1000, easing: (n) => n });
    };
    // Each step's end starts the next, a frame later, once a flight starting in between is moving.
    const later = () => {
      if (!next) next = requestAnimationFrame(spin);
    };
    const hold = () => {
      held = true;
    };
    const release = () => {
      held = false;
      later();
    };
    map.on('moveend', later);
    map.on('mousedown', hold);
    map.on('touchstart', hold);
    map.on('mouseup', release);
    map.on('touchend', release);
    later();
    return () => {
      cancelAnimationFrame(next);
      map.off('moveend', later);
      map.off('mousedown', hold);
      map.off('touchstart', hold);
      map.off('mouseup', release);
      map.off('touchend', release);
    };
  }, [map, ready, reduced]);

  const canRide = Boolean(map && ready && !reduced && path && path.length > 1);

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" data-testid="schedule-map" />
      {map ? (
        <button
          type="button"
          title={t('schedule.showGlobe')}
          aria-label={t('schedule.showGlobe')}
          onClick={() => {
            ride(false);
            map.flyTo({
              center: lon !== undefined && lat !== undefined ? [lon, lat] : map.getCenter(),
              zoom: GLOBE_ZOOM,
              pitch: 0,
              bearing: 0,
              padding: JSON.parse(pad) as mapboxgl.PaddingOptions,
              speed: 1.6,
              curve: 1.6,
              essential: true,
            });
          }}
          className="absolute top-[5.25rem] right-2.5 grid size-[29px] place-items-center rounded-[4px] bg-white text-[#333] shadow-[0_0_0_2px_rgb(0_0_0/0.1)] hover:bg-[#f2f2f2]"
        >
          <Globe size={16} />
        </button>
      ) : null}
      {canRide ? (
        <button
          type="button"
          aria-pressed={riding}
          onClick={() => {
            ride(!riding);
            if (riding) flyHome.current();
          }}
          className="absolute right-2.5 bottom-9 flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface-1/90 px-3 text-sm font-semibold text-ink-1 shadow-lg backdrop-blur hover:bg-surface-2"
          data-testid="schedule-ride"
        >
          {riding ? <Square size={14} aria-hidden /> : <Play size={14} aria-hidden />}
          {riding ? t('schedule.stopLap') : t('schedule.driveLap')}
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
