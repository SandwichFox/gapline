// The 3D map's mini map: the whole circuit, small, with the cars on it, for the views that ride
// along with one car (heli, chase, onboard), where the rest of the field is out of sight.

import { interpolatePosSmooth, teamColor, type DriverRow } from '@gapline/core';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { pathOf, type Geometry } from '../../lib/data/circuit';
import { carFrameClock, useSession } from '../../lib/session/store';

export function MiniMap({
  geometry,
  rows,
  selected,
}: {
  geometry: Geometry;
  rows: DriverRow[];
  selected: string | undefined;
}) {
  const { t } = useTranslation();
  const svg = useRef<SVGSVGElement>(null);
  const dots = useRef(new Map<string, SVGCircleElement>());
  const s = geometry.size;

  useEffect(() => {
    const win = svg.current?.ownerDocument.defaultView ?? window;
    const renderTime = carFrameClock();
    let raf = 0;
    const frame = (ts: number) => {
      raf = win.requestAnimationFrame(frame);
      const renderT = renderTime(ts);
      if (renderT === undefined) return;
      const { telemetry } = useSession.getState();
      for (const [num, el] of dots.current) {
        const p = interpolatePosSmooth(telemetry.pos.get(num) ?? [], renderT);
        el.style.display = p ? '' : 'none';
        if (!p) continue;
        const [x, y] = geometry.project(p.x, p.y);
        el.setAttribute('cx', x.toFixed(1));
        el.setAttribute('cy', y.toFixed(1));
      }
    };
    raf = win.requestAnimationFrame(frame);
    return () => win.cancelAnimationFrame(raf);
  }, [geometry]);

  const cars = rows.filter((r) => !r.retired);
  // The selected car last, so that it is drawn on top.
  const ordered = [...cars.filter((r) => r.num !== selected), ...cars.filter((r) => r.num === selected)];
  return (
    <div
      data-testid="map3d-minimap"
      className="gl-minimap pointer-events-none absolute bottom-19 left-2 h-28 w-40 rounded-panel border border-white/12 bg-[rgb(14_14_20/0.8)] p-2 shadow-xl backdrop-blur-md"
    >
      <svg
        ref={svg}
        viewBox={geometry.viewBox}
        className="size-full"
        role="img"
        aria-label={t('map.options.miniMap')}
      >
        <path
          d={pathOf(geometry.track, true)}
          fill="none"
          className="gl-minimap-track"
          stroke="rgb(255 255 255 / 0.45)"
          strokeWidth={s * 0.02}
          strokeLinejoin="round"
        />
        {ordered.map((r) => (
          <circle
            key={r.num}
            ref={(el) => {
              if (el) dots.current.set(r.num, el);
              else dots.current.delete(r.num);
            }}
            style={{ display: 'none' }}
            r={s * (r.num === selected ? 0.045 : 0.028)}
            fill={teamColor(r.color.slice(1))}
            stroke={r.num === selected ? '#fff' : 'rgb(14 14 20)'}
            strokeWidth={s * (r.num === selected ? 0.012 : 0.006)}
          />
        ))}
      </svg>
    </div>
  );
}
