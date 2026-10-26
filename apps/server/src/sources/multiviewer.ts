// Circuit outlines from the MultiViewer API (community data used by most F1 timing tools):
// track points in the same coordinate system as car positions, corners, marshal sectors, and
// typical pit lane time loss.

import type { DiskCache } from '../cache/disk-cache';
import { DEMO_CIRCUIT_KEY, demoCircuit } from '../cli/demo-data';

export const MULTIVIEWER = 'https://api.multiviewer.app/api/v1/circuits';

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
  marshalLights?: CircuitPoint[];
  pitLoss?: { normal?: string; sc?: string; vsc?: string };
  /** Outline index each timing mini-sector ends at, the outline starting at the line. */
  miniSectorsIndexes?: number[];
}

export async function getCircuit(cache: DiskCache, key: number, year: number): Promise<Circuit | undefined> {
  if (key === DEMO_CIRCUIT_KEY) return demoCircuit();
  // Layouts rarely change; fall back to the previous year's layout when this year's is missing.
  for (const y of [year, year - 1, year - 2]) {
    try {
      const c = await cache.json<Circuit>(`${MULTIVIEWER}/${key}/${y}`, 30 * 86400_000);
      if (c?.x?.length) {
        return {
          circuitKey: c.circuitKey,
          circuitName: c.circuitName,
          x: c.x,
          y: c.y,
          rotation: c.rotation,
          corners: c.corners ?? [],
          marshalSectors: c.marshalSectors ?? [],
          marshalLights: c.marshalLights ?? [],
          pitLoss: c.pitLoss,
          miniSectorsIndexes: c.miniSectorsIndexes,
        };
      }
    } catch {
      // try the next year
    }
  }
  return undefined;
}
