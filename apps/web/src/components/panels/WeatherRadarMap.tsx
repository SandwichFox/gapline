import type { RadarFrame, RadarResponse } from '@gapline/core';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function WeatherRadarMap({ data, frame }: { data: RadarResponse; frame: RadarFrame }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map>(undefined);
  const [failed, setFailed] = useState(false);
  const place = data.place!;
  useEffect(() => {
    if (!box.current) return;
    let m: mapboxgl.Map;
    try {
      m = new mapboxgl.Map({
        container: box.current,
        center: [place.lon, place.lat],
        zoom: 7,
        style: {
          version: 8,
          sources: {
            base: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: '© OpenStreetMap contributors',
            },
          },
          layers: [{ id: 'base', type: 'raster', source: 'base' }],
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    map.current = m;
    m.addControl(new mapboxgl.NavigationControl({ showCompass: false }));
    new mapboxgl.Marker({ color: '#e10600' }).setLngLat([place.lon, place.lat]).addTo(m);
    m.on('error', () => setFailed(true));
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = undefined;
    };
  }, [place.lon, place.lat]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const update = () => {
      const tiles = [`${data.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`];
      const source = m.getSource('radar') as mapboxgl.RasterTileSource | undefined;
      if (source) source.setTiles(tiles);
      else {
        m.addSource('radar', { type: 'raster', tiles, tileSize: 256, maxzoom: 7 });
        m.addLayer({
          id: 'radar',
          type: 'raster',
          source: 'radar',
          paint: { 'raster-opacity': 0.75, 'raster-fade-duration': 0 },
        });
      }
    };
    if (m.isStyleLoaded()) update();
    else m.once('load', update);
    return () => {
      m.off('load', update);
    };
  }, [data.host, frame, place.lon, place.lat]);
  return (
    <>
      <div ref={box} className="absolute inset-0" />
      {failed ? (
        <p className="absolute top-2 left-2 rounded bg-surface-1 p-2 text-xs">{t('radar.tilesFailed')}</p>
      ) : null}
    </>
  );
}
