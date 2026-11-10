import type { GameCircuitFit } from '@gapline/core';
import { describe, expect, it } from 'vitest';
import { buildGeometry, fittedCircuit, type Circuit } from './circuit';

/** A square of 4 × 1000 units, anticlockwise, in points 100 apart, starting at the bottom left. */
function square(): Circuit {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < 40; i++) {
    const side = Math.floor(i / 10);
    const k = (i % 10) * 100;
    const [px, py] = [
      [k, 0],
      [1000, k],
      [1000 - k, 1000],
      [0, 1000 - k],
    ][side]!;
    x.push(px!);
    y.push(py!);
  }
  return {
    circuitKey: 55,
    circuitName: 'Square',
    x,
    y,
    rotation: 0,
    corners: [{ number: 1, angle: 0, length: 0, trackPosition: { x: 1000, y: 0 } }],
    marshalSectors: [],
    miniSectorsIndexes: [5, 10],
  };
}

const fit = (o: Partial<GameCircuitFit>): GameCircuitFit => ({
  Key: 55,
  Year: 2025,
  // Game x/y swapped and halved: the circuit's point (x, y) is the game's (2y, 2x).
  Transform: [0, 0.5, 0.5, 0, 0, 0],
  Offset: 0.25,
  Reverse: false,
  Rms: 10,
  ...o,
});

describe('the real circuit in a game session', () => {
  it("starts at the game's line and runs its way", () => {
    const c = fittedCircuit(square(), fit({}), [0, 0.5]);
    // A quarter of the way round: the bottom right corner, then up the right side.
    expect([c.x[0], c.y[0]]).toEqual([1000, 0]);
    expect([c.x[1], c.y[1]]).toEqual([1000, 100]);
    expect(c.marshalSectors.map((m) => m.trackPosition)).toEqual([
      { x: 1000, y: 0 },
      { x: 0, y: 1000 },
    ]);
    expect(c.miniSectorsIndexes).toBeUndefined();
    expect(c.corners).toHaveLength(1);

    const back = fittedCircuit(square(), fit({ Reverse: true }), [0.25]);
    expect([back.x[1], back.y[1]]).toEqual([900, 0]);
    expect(back.marshalSectors[0]!.trackPosition).toEqual({ x: 0, y: 0 });
  });

  it('puts game positions on the outline, and draws corners where they are', () => {
    const c = fittedCircuit(square(), fit({}));
    expect(c.toCircuit!(200, 1000)).toEqual([500, 100]);
    const g = buildGeometry(c);
    const plain = buildGeometry({ ...c, toCircuit: undefined });
    expect(g.project(200, 1000)).toEqual(plain.project(500, 100));
    expect(g.corners).toEqual(plain.corners);
  });
});
