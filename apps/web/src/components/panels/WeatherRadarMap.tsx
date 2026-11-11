import type { RadarFrame, RadarResponse } from '@gapline/core';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function WeatherRadarMap({ data, frame }: { data: RadarResponse; frame: RadarFrame }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(undefined);
  const radar = useRef<L.TileLayer>(undefined);
  const [failed, setFailed] = useState(false);
  const place = data.place!;
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { center: [place.lat, place.lon], zoom: 7, maxZoom: 12 });
    map.current = m;
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(m);
    base.on('tileerror', () => setFailed(true));
    L.circleMarker([place.lat, place.lon], {
      radius: 6,
      color: '#fff',
      weight: 2,
      fillColor: '#e10600',
      fillOpacity: 1,
    }).addTo(m);
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = undefined;
      radar.current = undefined;
    };
  }, [place.lon, place.lat]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const url = `${data.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
    if (radar.current) radar.current.setUrl(url);
    else {
      radar.current = L.tileLayer(url, {
        tileSize: 256,
        maxNativeZoom: 7,
        maxZoom: 12,
        opacity: 0.75,
        attribution: '<a href="https://www.rainviewer.com">RainViewer</a>',
        className: 'radar-tile',
      }).addTo(m);
      radar.current.on('tileerror', () => setFailed(true));
    }
  }, [data.host, frame, place.lon, place.lat]);
  return (
    <>
      <div ref={box} className="absolute inset-0 isolate" data-testid="radar-map" />
      {failed ? (
        <p className="absolute top-2 left-12 z-[1000] rounded bg-surface-1 p-2 text-xs">
          {t('radar.tilesFailed')}
        </p>
      ) : null}
    </>
  );
}
