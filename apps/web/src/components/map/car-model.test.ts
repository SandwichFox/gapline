import { NodeIO } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The 3D map's car (public/models/car.glb, made by scripts/car-model.mjs).
describe('the 3D map’s car model', async () => {
  const doc = await new NodeIO().read(path.join(import.meta.dirname, '../../../public/models/car.glb'));
  const scene = doc.getRoot().listScenes()[0]!;
  const meshes = new Map(
    doc
      .getRoot()
      .listMeshes()
      .map((m) => [m.getName(), m]),
  );

  it('has the parts the map paints, each light enough for a field of cars', () => {
    expect([...meshes.keys()].sort()).toEqual(['bands', 'body', 'carbon', 'details', 'tyres']);
    let total = 0;
    for (const mesh of meshes.values())
      for (const prim of mesh.listPrimitives()) {
        expect(prim.getAttribute('NORMAL')).not.toBeNull();
        total += prim.getIndices()!.getCount() / 3;
      }
    expect(total).toBeLessThan(50_000);
  });

  it('is the size of a real car, standing on the ground, centred, nose along +x', () => {
    const { min, max } = getBounds(scene);
    expect(max[0] - min[0]).toBeGreaterThan(5);
    expect(max[0] - min[0]).toBeLessThan(6);
    expect(max[1] - min[1]).toBeGreaterThan(1.8);
    expect(max[1] - min[1]).toBeLessThan(2.1);
    expect(min[2]).toBeGreaterThan(-0.01);
    expect(max[2]).toBeLessThan(1.3);
    expect(max[1]).toBeCloseTo(-min[1], 1);
    // The front wing reaches further ahead of the axles than the rear wing behind them.
    expect(max[0]).toBeGreaterThan(-min[0]);
  });
});
