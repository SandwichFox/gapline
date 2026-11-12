// Builds the 3D map's car (public/models/car.glb) from the "2026 Redbull RB22" model by Dave Love
// (https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383,
// CC BY 4.0). Download it from Sketchfab as glTF, unpack it and run:
//
//   node scripts/car-model.mjs path/to/scene.gltf
//
// The model's parts are sorted into the groups the map draws (car-layer.ts), each one mesh with
// positions and normals only: the bodywork (painted in each team's colour, so the livery and its
// decals go), the carbon parts, the tyres, the tyres' sidewall bands (rings added here, painted in
// the compound's colour), the bright details (rims, discs and a helmet) and the steering wheel. The
// rest of the cockpit's insides go, and each group is simplified, so that a field of 22 cars stays
// light. The front wheels' parts and the steering wheel are meshes of their own, placed by their
// node at the point they turn about, so that the map can steer them; an empty node, `tcam`, marks
// the top of the T-cam above the driver's head, where the onboard camera sits.
//
// Output units are metres. The nose points along +x, +y is the car's left, +z is up, and the car
// stands on z = 0, centred between its axles.

import { Document, NodeIO } from '@gltf-transform/core';
import { simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const source = process.argv[2];
if (!source) {
  console.error('usage: node scripts/car-model.mjs path/to/scene.gltf');
  process.exit(1);
}

/** Which group each of the model's materials goes to (left out: the cockpit and the decals). */
const GROUP = {
  'redbull_paint.007': 'body',
  'redbull_color.005': 'body',
  'redbull_carbon1.007': 'carbon',
  'redbull_carbon2.007': 'carbon',
  'redbull_carbon3.007': 'carbon',
  'redbull_detail.007': 'carbon',
  'generics2.007': 'carbon',
  'redbull_mirror_right.005': 'carbon',
  'glass.005': 'carbon',
  'rear_light_2.007': 'carbon',
  'sidewall.007': 'tyres',
  'redbull_wheel_hub.007': 'details',
  'discs.007': 'details',
  'chrome.006': 'details',
  'redbull_steeringwheel.004': 'steering',
};
/** How many triangles each group keeps, at most. */
const BUDGET = { body: 14_000, carbon: 16_000, tyres: 4_000, details: 3_000, steering: 2_000 };

const io = new NodeIO();
const input = await io.read(source);

/** Each group's triangles, in the map's frame: flat lists of positions and normals. */
const groups = Object.fromEntries(
  ['body', 'carbon', 'tyres', 'details', 'bands', 'steering'].map((g) => [g, { pos: [], nrm: [] }]),
);

/** The model's frame (y up, nose along +z, +x to the car's left) to the map's. */
const frame = ([x, y, z]) => [z, x, y];

/** The T-cam: the small painted part on top of the airbox. */
const tcam = { pos: [] };

for (const node of input.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  const apply = ([x, y, z], w) => [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
  ];
  for (const prim of mesh.listPrimitives()) {
    const group = GROUP[prim.getMaterial()?.getName() ?? ''];
    if (!group) continue;
    const pos = prim.getAttribute('POSITION');
    const nrm = prim.getAttribute('NORMAL');
    const idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    const out = groups[group];
    const isTcam = prim.getMaterial()?.getName() === 'redbull_color.005';
    for (let k = 0; k < count; k++) {
      const i = idx ? idx.getScalar(k) : k;
      const at = frame(apply(pos.getElement(i, []), 1));
      out.pos.push(...at);
      if (isTcam) tcam.pos.push(...at);
      const n = frame(apply(nrm ? nrm.getElement(i, []) : [0, 1, 0], 0));
      const l = Math.hypot(...n) || 1;
      out.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
}

// Stand the car on the ground, centred between its axles (the tyres' middle) and side to side.
const box = (list) => {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < list.length; i += 3)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], list[i + a]);
      hi[a] = Math.max(hi[a], list[i + a]);
    }
  return { lo, hi };
};
const tyres = box(groups.tyres.pos);
const all = box(Object.values(groups).flatMap((g) => g.pos));
const shift = [-(tyres.lo[0] + tyres.hi[0]) / 2, -(all.lo[1] + all.hi[1]) / 2, -tyres.lo[2]];
for (const g of [...Object.values(groups), tcam])
  for (let i = 0; i < g.pos.length; i += 3) for (let a = 0; a < 3; a++) g.pos[i + a] += shift[a];

// The four wheels, from the tyres' triangles by quarter: centre, radius and outer face.
const wheels = [];
for (const front of [true, false])
  for (const left of [true, false]) {
    const pts = [];
    const { pos } = groups.tyres;
    for (let i = 0; i < pos.length; i += 3)
      if (pos[i] > 0 === front && pos[i + 1] > 0 === left) pts.push(pos[i], pos[i + 1], pos[i + 2]);
    const { lo, hi } = box(pts);
    wheels.push({
      front,
      left,
      y: (lo[1] + hi[1]) / 2,
      x: (lo[0] + hi[0]) / 2,
      z: (lo[2] + hi[2]) / 2,
      r: (hi[2] - lo[2]) / 2,
      side: left ? hi[1] + 0.004 : lo[1] - 0.004,
      out: left ? 1 : -1,
    });
  }

// A band round each tyre's outer sidewall, for the compound's colour.
for (const w of wheels) {
  const n = 32;
  const [r0, r1] = [w.r * 0.74, w.r * 0.88];
  const at = (a, r) => [w.x + Math.cos(a) * r, w.side, w.z + Math.sin(a) * r];
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * 2 * Math.PI;
    const a1 = ((k + 1) / n) * 2 * Math.PI;
    const quad = [at(a0, r0), at(a0, r1), at(a1, r1), at(a1, r0)];
    // Facing outwards: wound anticlockwise as seen from that side.
    const tris = w.out > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const t of tris) {
      groups.bands.pos.push(...quad[t]);
      groups.bands.nrm.push(0, w.out, 0);
    }
  }
}

// A helmet in the cockpit, where the model has none: just ahead of the airbox, below the halo.
{
  const body = box(groups.body.pos);
  const cx = -0.35;
  const cz = body.hi[2] - 0.42;
  const r = 0.14;
  const rings = 12;
  const segs = 16;
  const p = (i, j) => {
    const th = (i / rings) * Math.PI;
    const ph = (j / segs) * 2 * Math.PI;
    return [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
  };
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segs; j++) {
      const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
      for (const t of [0, 1, 2, 0, 2, 3]) {
        groups.details.pos.push(cx + q[t][0] * r, q[t][1] * r, cz + q[t][2] * r);
        groups.details.nrm.push(...q[t]);
      }
    }
}

// The front wheels' tyres, rims and bands apart, each about its wheel's centre; and the steering
// wheel about its own.
/** Where each output mesh's node sits: the point its geometry is placed about. */
const pivots = {};
const take = (from, keep) => {
  const out = { pos: [], nrm: [] };
  const rest = { pos: [], nrm: [] };
  for (let i = 0; i < from.pos.length; i += 9) {
    const c = [0, 1, 2].map((a) => (from.pos[i + a] + from.pos[i + 3 + a] + from.pos[i + 6 + a]) / 3);
    const to = keep(c) ? out : rest;
    to.pos.push(...from.pos.slice(i, i + 9));
    to.nrm.push(...from.nrm.slice(i, i + 9));
  }
  from.pos = rest.pos;
  from.nrm = rest.nrm;
  return out;
};
const about = (g, [px, py, pz]) => {
  for (let i = 0; i < g.pos.length; i += 3) {
    g.pos[i] -= px;
    g.pos[i + 1] -= py;
    g.pos[i + 2] -= pz;
  }
  return g;
};
for (const w of wheels.filter((w) => w.front)) {
  const side = w.left ? 'fl' : 'fr';
  const centre = [w.x, w.y, w.z];
  const near = ([x, y, z]) => Math.hypot(x - w.x, z - w.z) < w.r + 0.05 && y > 0 === w.left && x > 0.8;
  for (const part of ['tyres', 'details', 'bands']) {
    groups[`${part}-${side}`] = about(take(groups[part], near), centre);
    pivots[`${part}-${side}`] = centre;
  }
}
{
  const { lo, hi } = box(groups.steering.pos);
  const centre = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
  about(groups.steering, centre);
  pivots.steering = centre;
}

// Each group welded and simplified on its own, then one mesh per group in the output.
await MeshoptSimplifier.ready;
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene();
for (const [name, g] of Object.entries(groups)) {
  const work = new Document();
  const workBuffer = work.createBuffer();
  const accessor = (d, b, array) => d.createAccessor().setType('VEC3').setArray(array).setBuffer(b);
  const prim = work
    .createPrimitive()
    .setAttribute('POSITION', accessor(work, workBuffer, new Float32Array(g.pos)))
    .setAttribute('NORMAL', accessor(work, workBuffer, new Float32Array(g.nrm)));
  work.createScene().addChild(work.createNode(name).setMesh(work.createMesh(name).addPrimitive(prim)));
  await work.transform(weld());
  const budget = BUDGET[name] ?? BUDGET[name.split('-')[0]] / 4;
  const tris = prim.getIndices().getCount() / 3;
  if (budget && tris > budget)
    await work.transform(simplify({ simplifier: MeshoptSimplifier, ratio: budget / tris, error: 0.01 }));
  const done = work.getRoot().listMeshes()[0].listPrimitives()[0];
  const indices = done.getIndices().getArray();
  const outPrim = doc
    .createPrimitive()
    .setAttribute('POSITION', accessor(doc, buffer, done.getAttribute('POSITION').getArray()))
    .setAttribute('NORMAL', accessor(doc, buffer, done.getAttribute('NORMAL').getArray()))
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(indices.length > 65535 ? new Uint32Array(indices) : indices)
        .setBuffer(buffer),
    );
  scene.addChild(
    doc
      .createNode(name)
      .setTranslation(pivots[name] ?? [0, 0, 0])
      .setMesh(doc.createMesh(name).addPrimitive(outPrim)),
  );
  console.log(name.padEnd(8), `${tris} → ${indices.length / 3} triangles`);
}

{
  const { lo, hi } = box(tcam.pos);
  scene.addChild(doc.createNode('tcam').setTranslation([(lo[0] + hi[0]) / 2, 0, hi[2]]));
  console.log('tcam', ((lo[0] + hi[0]) / 2).toFixed(2), hi[2].toFixed(2));
}

const out = path.join(import.meta.dirname, '..', 'public', 'models');
mkdirSync(out, { recursive: true });
await io.write(path.join(out, 'car.glb'), doc);
console.log(
  'wheels',
  wheels.map((w) => `${w.x.toFixed(2)},${w.side.toFixed(2)} r${w.r.toFixed(2)}`).join('  '),
);
