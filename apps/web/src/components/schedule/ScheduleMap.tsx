// The calendar's map: every weekend of the season as a dot where its circuit is, coloured by where
// it stands, and a flight to the circuit picked. Loaded only where a Mapbox token is set (mapbox-gl
// is large).

import type { ScheduleRound } from '@gapline/core';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoundStatus } from '../../lib/schedule';

const STYLES = {
  dark: 'mapbox://styles/mapbox/dark-v11',
  light: 'mapbox://styles/mapbox/light-v11',
};

/** Close enough to see the circuit itself on the map. */
const CIRCUIT_ZOOM = 13.6;

export default function ScheduleMap({
  token,
  rounds,
  status,
  selected,
  onSelect,
  theme,
  padding,
}: {
  token: string;
  rounds: ScheduleRound[];
  status: (r: ScheduleRound) => RoundStatus;
  selected?: number;
  onSelect: (round: number) => void;
  theme: 'dark' | 'light';
  /** Room the panels over the map take, so that the circuit lands in the open part. */
  padding: { top: number; bottom: number; left: number; right: number };
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<mapboxgl.Map>();
  const markers = useRef(new Map<number, { marker: mapboxgl.Marker; el: HTMLButtonElement }>());
  const select = useRef(onSelect);
  select.current = onSelect;
  const [error, setError] = useState<string>();

  // The map, once per token and theme.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: el,
        accessToken: token,
        style: STYLES[theme],
        center: [10, 25],
        zoom: 1.3,
        projection: 'mercator',
        attributionControl: true,
        cooperativeGestures: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    setMap(map);
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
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
    };
  }, [token, theme, t]);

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

  // Off to the circuit picked; the whole season when it has no location.
  const target = rounds.find((r) => r.round === selected);
  const lat = target?.lat;
  const lon = target?.lon;
  const pad = JSON.stringify(padding);
  useEffect(() => {
    if (!map) return;
    const padding = JSON.parse(pad) as mapboxgl.PaddingOptions;
    const fly = () => {
      if (lat !== undefined && lon !== undefined)
        map.flyTo({
          center: [lon, lat],
          zoom: CIRCUIT_ZOOM,
          padding,
          speed: 1.6,
          curve: 1.6,
          essential: true,
        });
    };
    if (map.loaded()) fly();
    else map.once('load', fly);
    return () => {
      map.off('load', fly);
    };
  }, [map, lat, lon, pad]);

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" data-testid="schedule-map" />
      {error ? (
        <p className="absolute inset-x-4 top-4 rounded-md bg-surface-1/90 px-3 py-2 text-sm text-s-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}
