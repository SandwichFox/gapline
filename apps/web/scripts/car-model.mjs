// Builds the 3D map's car (public/models/car-body.glb and car-wheels.glb): a plain open-wheel
// race car of boxes and cylinders, our own and no particular team's. The body is white so the
// map can paint it in the team's colour; the wheels are a model of their own, so they stay dark.
//
//   node scripts/car-model.mjs
//
// Units are metres, glTF axes: x forward (the nose), y up, z to the side. About 5.6 × 2 m.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Triangles with flat normals, built from boxes and cylinders. */
class Mesh {
  pos = [];
  nrm = [];
  /** A triangle a-b-c (anticlockwise seen from outside). */
  tri(a, b, c) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    for (const p of [a, b, c]) {
      this.pos.push(...p);
      this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  /** A quad a-b-c-d (anticlockwise seen from outside). */
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** A box from [x0, y0, z0] to [x1, y1, z1]; `taper` narrows its front (+x) end, a factor of z. */
  box([x0, y0, z0], [x1, y1, z1], taper = 1) {
    const zc = (z0 + z1) / 2;
    const zf = (z) => zc + (z - zc) * taper;
    const p = (x, y, z) => [x, y, x === x1 ? zf(z) : z];
    const c = [
      p(x0, y0, z0),
      p(x1, y0, z0),
      p(x1, y1, z0),
      p(x0, y1, z0),
      p(x0, y0, z1),
      p(x1, y0, z1),
      p(x1, y1, z1),
      p(x0, y1, z1),
    ];
    const f = (a, b, cc, d) => this.quad(c[a], c[b], c[cc], c[d]);
    f(0, 3, 2, 1); // z0 side
    f(4, 5, 6, 7); // z1 side
    f(0, 1, 5, 4); // bottom
    f(3, 7, 6, 2); // top
    f(0, 4, 7, 3); // back
    f(1, 2, 6, 5); // front
  }
  /** A wheel: a cylinder along z, centred at [x, y, z]. */
  wheel([x, y, z], r, w, n = 20) {
    const ring = (dz) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 2 * Math.PI;
        return [x + r * Math.cos(a), y + r * Math.sin(a), z + dz];
      });
    const a = ring(-w / 2);
    const b = ring(w / 2);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad(a[i], a[j], b[j], b[i]);
      // The caps: wedges to the centre.
      this.tri([x, y, z - w / 2], a[j], a[i]);
      this.tri([x, y, z + w / 2], b[i], b[j]);
    }
  }
}

function glb(mesh, color, name) {
  const pos = new Float32Array(mesh.pos);
  const nrm = new Float32Array(mesh.nrm);
  const count = pos.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], pos[i * 3 + k]);
      max[k] = Math.max(max[k], pos[i * 3 + k]);
    }
  // Mapbox reads only indexed primitives.
  const idx = Uint16Array.from({ length: count }, (_, i) => i);
  const idxBytes = Buffer.from(idx.buffer);
  const bin = Buffer.concat([
    Buffer.from(pos.buffer),
    Buffer.from(nrm.buffer),
    idxBytes,
    Buffer.alloc((4 - (idxBytes.length % 4)) % 4),
  ]);
  const json = {
    asset: { version: '2.0', generator: 'gapline scripts/car-model.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [
      { name, pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0.2, roughnessFactor: 0.5 } },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: nrm.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength + nrm.byteLength, byteLength: idx.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count, type: 'SCALAR' },
    ],
  };
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const d = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + j.length + 8 + d.length, 8);
  const chunk = (b, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(b.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, b]);
  };
  return Buffer.concat([header, chunk(j, 0x4e4f534a), chunk(d, 0x004e4942)]);
}

const body = new Mesh();
body.box([-2.0, 0.12, -0.34], [1.2, 0.52, 0.34], 0.7); // monocoque
body.box([-1.3, 0.12, -0.8], [0.45, 0.48, 0.8], 0.65); // sidepods
body.box([1.2, 0.18, -0.24], [2.55, 0.46, 0.24], 0.45); // nose
body.box([2.25, 0.06, -0.95], [2.8, 0.14, 0.95]); // front wing
body.box([2.3, 0.06, -1.0], [2.75, 0.32, -0.95]); // front wing endplates
body.box([2.3, 0.06, 0.95], [2.75, 0.32, 1.0]);
body.box([-1.7, 0.48, -0.22], [-0.55, 0.92, 0.22], 0.5); // engine cover and airbox
body.box([-2.45, 0.35, -0.04], [-2.25, 0.8, 0.04]); // rear wing pillar
body.box([-2.75, 0.8, -0.52], [-2.2, 0.98, 0.52]); // rear wing
body.box([-2.75, 0.3, -0.56], [-2.2, 1.02, -0.52]); // rear wing endplates
body.box([-2.75, 0.3, 0.52], [-2.2, 1.02, 0.56]);
body.box([-2.6, 0.08, -0.5], [-2.0, 0.2, 0.5]); // diffuser

const wheels = new Mesh();
for (const x of [1.8, -1.65])
  for (const side of [-1, 1]) wheels.wheel([x, 0.36, side * 0.82], 0.36, x > 0 ? 0.36 : 0.42);
// Cockpit and halo give the body its open-wheel silhouette while remaining unpainted.
wheels.box([-0.55, 0.5, -0.22], [0.25, 0.57, 0.22]);
wheels.box([-0.45, 0.64, -0.26], [0.35, 0.69, -0.21]);
wheels.box([-0.45, 0.64, 0.21], [0.35, 0.69, 0.26]);
wheels.box([0.29, 0.5, -0.035], [0.35, 0.69, 0.035]);

const out = path.join(import.meta.dirname, '../public/models');
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'car-body.glb'), glb(body, [1, 1, 1, 1], 'body'));
writeFileSync(path.join(out, 'car-wheels.glb'), glb(wheels, [0.06, 0.06, 0.07, 1], 'wheels'));
console.log('wrote', out);
