import { Box3, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCar } from './car-model';

describe('buildCar', () => {
  const parts = buildCar();
  const box = new Box3();
  for (const g of Object.values(parts)) box.expandByObject(new Mesh(g));

  it('is about the size of a real car, standing on the ground with its nose along +x', () => {
    expect(box.max.x - box.min.x).toBeGreaterThan(5.4);
    expect(box.max.x - box.min.x).toBeLessThan(6);
    expect(box.max.y - box.min.y).toBeGreaterThan(1.8);
    expect(box.max.y - box.min.y).toBeLessThan(2.1);
    expect(box.min.z).toBeGreaterThan(-1e-6);
    expect(box.max.z).toBeLessThan(1.2);
    // The front wing is ahead of the front wheels by more than the rear wing is behind the rear.
    expect(box.max.x).toBeGreaterThan(-box.min.x - 0.2);
  });

  it('has every group ready to draw, with normals for the light', () => {
    for (const g of Object.values(parts)) {
      expect(g.getAttribute('position').count).toBeGreaterThan(0);
      expect(g.getAttribute('normal').count).toBe(g.getAttribute('position').count);
    }
  });

  it('is symmetric across its centre line', () => {
    expect(box.max.y).toBeCloseTo(-box.min.y, 5);
  });
});
