// Track geometry: MultiViewer outlines share the coordinate system of car positions (y up),
// so both go through the same transform: flip y for the screen, then rotate.

import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface CircuitPoint {
  number: number;
  letter?: string;
  angle: number;
  length: number;
  trackPosition: { x: number; y: number };
}

export interface Circuit {
  circuitKey: number;
  circuitName: string;
  x: number[];
  y: number[];
  rotation: number;
  corners: CircuitPoint[];
  marshalSectors: CircuitPoint[];
  pitLoss?: { normal?: string; sc?: string; vsc?: string };
}

export function useCircuit(key: number | undefined, year: number | undefined) {
  return useQuery({
    queryKey: ['circuit', key, year],
    queryFn: () => api<Circuit>(`/api/circuits/${key}/${year}`),
    enabled: Boolean(key && year),
    staleTime: Infinity,
    retry: false,
  });
}

export interface Geometry {
  /** Maps feed coordinates to screen coordinates. */
  project(x: number, y: number): [number, number];
  track: [number, number][];
  viewBox: string;
  /** Size of the drawing, for scaling strokes and labels. */
  size: number;
  /** Track point index where each marshal sector starts, in sector order. */
  sectorStarts: { number: number; index: number }[];
  corners: { label: string; x: number; y: number }[];
}

export function buildGeometry(c: Circuit): Geometry {
  const rad = (c.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (Math.min(...c.x) + Math.max(...c.x)) / 2;
  const cy = (Math.min(...c.y) + Math.max(...c.y)) / 2;
  const project = (x: number, y: number): [number, number] => {
    const dx = x - cx;
    const dy = -(y - cy);
    return [dx * cos - dy * sin, dx * sin + dy * cos];
  };
  const track = c.x.map((x, i) => project(x, c.y[i]!));
  const xs = track.map((p) => p[0]);
  const ys = track.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const size = Math.max(maxX - minX, maxY - minY);
  const pad = size * 0.08;

  const nearest = (x: number, y: number) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < c.x.length; i++) {
      const d = (c.x[i]! - x) ** 2 + (c.y[i]! - y) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  const sectorStarts = [...c.marshalSectors]
    .sort((a, b) => a.number - b.number)
    .map((s) => ({ number: s.number, index: nearest(s.trackPosition.x, s.trackPosition.y) }));

  const corners = c.corners.map((corner) => {
    // Labels sit off the track along the corner's outward angle (in feed coordinates).
    const a = (corner.angle * Math.PI) / 180;
    const off = size * 0.04;
    const [x, y] = project(
      corner.trackPosition.x + Math.cos(a) * off,
      corner.trackPosition.y + Math.sin(a) * off,
    );
    return { label: `${corner.number}${corner.letter ?? ''}`, x, y };
  });

  return {
    project,
    track,
    viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
    size,
    sectorStarts,
    corners,
  };
}

export function pathOf(points: [number, number][], close = false): string {
  if (!points.length) return '';
  return `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
}

/** Track points of each marshal sector (sector n runs from its start to the next one's). */
export function sectorPaths(g: Geometry): { number: number; points: [number, number][] }[] {
  const n = g.track.length;
  return g.sectorStarts.map((s, i) => {
    const next = g.sectorStarts[(i + 1) % g.sectorStarts.length]!.index;
    const points: [number, number][] = [];
    for (let k = s.index; ; k = (k + 1) % n) {
      points.push(g.track[k]!);
      if (k === next || points.length > n) break;
    }
    return { number: s.number, points };
  });
}
