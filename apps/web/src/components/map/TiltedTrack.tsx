// A circuit's shape (north up, in a 100 × 100 box) laid out tilted, as if on the ground in front
// of you, over a grid and its shadow, with a car lapping it. All CSS (dashes moving along the
// line), so phones keep it at no cost to speak of; with reduced motion the car waits on the start
// line. The schedule shows it in place of the globe, the home page's calendar tile as its circuit.

import type { CSSProperties } from 'react';

/** The car's trail, as fractions of a lap, longest first: fainter further back. */
const TRAIL = [
  { length: 0.16, opacity: 0.22 },
  { length: 0.09, opacity: 0.45 },
  { length: 0.04, opacity: 0.9 },
] as const;
/** Seconds the car takes for a lap. */
const LAP = 14;

export function TiltedTrack({
  outline,
  className = '',
  style,
  testId,
}: {
  outline: [number, number][];
  /** Sizes the square the circuit lies on (it stays square). */
  className?: string;
  style?: CSSProperties;
  /** Names the track `<testId>-track` and the car `<testId>-car` for the tests. */
  testId: string;
}) {
  const d = `M${outline.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
  const head = TRAIL[0].length;
  const stroke = (extra: Record<string, unknown>) => ({
    d,
    fill: 'none',
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
    ...extra,
  });
  return (
    <div
      aria-hidden
      className={`track-stage-ground relative aspect-square shrink-0 ${className}`}
      style={{ ['--lap' as string]: `${LAP}s`, ...style }}
    >
      <div className="track-stage-grid absolute -inset-[12%]" />
      <svg viewBox="-6 -6 112 112" className="absolute inset-0 h-full w-full text-ink-1">
        <path {...stroke({ stroke: 'rgb(0 0 0 / 0.35)', strokeWidth: 5 })} />
      </svg>
      <svg
        viewBox="-6 -6 112 112"
        className="absolute inset-0 h-full w-full text-ink-1"
        style={{ transform: 'translateZ(14px)' }}
        data-testid={`${testId}-track`}
      >
        <path {...stroke({ stroke: 'var(--surface-1)', strokeWidth: 4.6 })} />
        <path {...stroke({ stroke: 'currentColor', strokeWidth: 2 })} />
        {TRAIL.map(({ length, opacity }) => (
          <path
            key={length}
            {...stroke({
              stroke: 'var(--accent)',
              strokeWidth: 2.4,
              strokeOpacity: opacity,
              pathLength: 1,
              strokeDasharray: `${length} ${1 - length}`,
            })}
            className="track-stage-car track-stage-trail"
            style={{ ['--lag' as string]: `${-(head - length) * LAP}s` }}
          />
        ))}
        <path
          {...stroke({
            stroke: 'var(--accent)',
            strokeOpacity: 0.35,
            strokeWidth: 7,
            pathLength: 1,
            strokeDasharray: '0.0001 0.9999',
          })}
          className="track-stage-car"
          style={{ ['--lag' as string]: `${-head * LAP}s` }}
        />
        <path
          {...stroke({
            stroke: '#fff',
            strokeWidth: 3.6,
            pathLength: 1,
            strokeDasharray: '0.0001 0.9999',
          })}
          className="track-stage-car"
          style={{ ['--lag' as string]: `${-head * LAP}s` }}
          data-testid={`${testId}-car`}
        />
      </svg>
    </div>
  );
}
