// Track geometry: MultiViewer outlines share the coordinate system of car positions (y up),
// so both go through the same transform: flip y for the screen, then rotate.

import { cumulativeDistance, type GameTrack, type SessionInfo } from '@f1dash/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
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
  /** Outline index each timing mini-sector ends at (MultiViewer; the outline starts at the line). */
  miniSectorsIndexes?: number[];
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

/**
 * A game session's track as a circuit: the outline the server learned from where the cars drive
 * (it starts at the line), with the game's marshal zones as sectors. No corner numbers.
 */
export function gameCircuit(track: GameTrack | undefined): Circuit | undefined {
  const x = track?.X ?? [];
  const y = track?.Y ?? [];
  const n = Math.min(x.length, y.length);
  if (n < 10) return undefined;
  const length = track?.Length ?? 0;
  const zones = track?.Zones?.length ? track.Zones : [0];
  return {
    circuitKey: 0,
    circuitName: '',
    x: x.slice(0, n),
    y: y.slice(0, n),
    rotation: 0,
    corners: [],
    marshalSectors: zones.map((f, i) => {
      const at = Math.min(n - 1, Math.max(0, Math.round(f * n)));
      return {
        number: i + 1,
        angle: 0,
        length: Math.round(f * length),
        trackPosition: { x: x[at]!, y: y[at]! },
      };
    }),
  };
}

/** The session's circuit: F1's outline, or the learned one in game sessions. */
export function useSessionCircuit(info: SessionInfo | undefined, track: GameTrack | undefined) {
  const game = Boolean(info?.Game);
  const year = info?.StartDate ? Number(info.StartDate.slice(0, 4)) : undefined;
  const real = useCircuit(game ? undefined : info?.Meeting?.Circuit?.Key, year);
  const learned = useMemo(() => (game ? gameCircuit(track) : undefined), [game, track]);
  return game
    ? { data: learned, isLoading: false, game, coverage: track?.Coverage ?? 0 }
    : { data: real.data, isLoading: real.isLoading, game, coverage: 1 };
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
  /** Distance along the outline at each track point. */
  distance: number[];
  /** Start/finish line: a short mark across the track at the outline's first point. */
  startFinish: [[number, number], [number, number]];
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

  // The first marshal sector starts at the line (length 0), which is where outlines begin.
  const line = c.marshalSectors.find((m) => m.length === 0);
  const at = line ? nearest(line.trackPosition.x, line.trackPosition.y) : 0;
  const a = track[(at - 1 + track.length) % track.length]!;
  const b = track[(at + 1) % track.length]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [(-(b[1] - a[1]) / len) * size * 0.025, ((b[0] - a[0]) / len) * size * 0.025];
  const p = track[at]!;

  return {
    project,
    track,
    viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
    size,
    sectorStarts,
    distance: cumulativeDistance(c.x, c.y),
    startFinish: [
      [p[0] - nx, p[1] - ny],
      [p[0] + nx, p[1] + ny],
    ],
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
