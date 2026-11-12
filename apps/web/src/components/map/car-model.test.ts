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
    const wheels = ['fl', 'fr'].flatMap((side) => ['bands', 'details', 'tyres'].map((p) => `${p}-${side}`));
    expect([...meshes.keys()].sort()).toEqual(
      ['bands', 'body', 'carbon', 'details', 'steering', 'tyres', ...wheels].sort(),
    );
    let total = 0;
    for (const [name, mesh] of meshes)
      for (const prim of mesh.listPrimitives()) {
        expect(prim.getAttribute('NORMAL')).not.toBeNull();
        if (name !== 'steering') total += prim.getIndices()!.getCount() / 3;
      }
    expect(total).toBeLessThan(50_000);
  });

  it('keeps the model’s own steering wheel, textured, for the ridden car alone', () => {
    const prims = meshes.get('steering')!.listPrimitives();
    expect(prims.length).toBeGreaterThan(1);
    const wheel = prims.find((p) => p.getMaterial()?.getName() === 'redbull_steeringwheel.004')!;
    expect(wheel.getAttribute('TEXCOORD_0')).not.toBeNull();
    expect(wheel.getMaterial()!.getBaseColorTexture()?.getSize()?.[0]).toBeLessThanOrEqual(512);
    const tris = prims.reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
    expect(tris).toBeLessThan(25_000);
  });

  it('places the steered parts at their pivots, and marks the T-cam above the driver', () => {
    const node = (name: string) =>
      doc
        .getRoot()
        .listNodes()
        .find((n) => n.getName() === name)!;
    const [x, y] = node('tyres-fl').getTranslation();
    expect(x).toBeGreaterThan(1.4);
    expect(y).toBeGreaterThan(0.7);
    expect(node('tyres-fr').getTranslation()[1]).toBeCloseTo(-y, 2);
    const wheel = node('steering').getTranslation();
    expect(wheel[0]).toBeGreaterThan(0);
    const tcam = node('tcam').getTranslation();
    expect(tcam[0]).toBeLessThan(wheel[0]);
    expect(tcam[2]).toBeGreaterThan(1);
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
