// The 3D map's race car, built in three.js from simple shapes: a plain modern open-wheel car of
// our own, no particular team's. Its parts come in groups, one per material, so that a whole field
// of cars draws in a handful of instanced draw calls: the bodywork (painted in each team's
// colour), the carbon parts, the tyres, the tyres' sidewall bands (in the compound's colour), and
// the bright details (rims and the driver's helmet).
//
// Units are metres. The nose points along +x, +y is the car's left, +z is up, and the car stands
// on z = 0, centred on its wheelbase. About 5.7 m long and 1.95 m wide, like the real cars.

import {
  BoxGeometry,
  CylinderGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CarParts {
  body: BufferGeometry;
  carbon: BufferGeometry;
  tyres: BufferGeometry;
  bands: BufferGeometry;
  details: BufferGeometry;
}

type Point = [number, number, number];

/** How a block narrows or lowers towards its rear (x0) and front (x1) ends: shares of its size. */
interface Taper {
  /** Width at the rear and the front. */
  rw?: number;
  fw?: number;
  /** Height above its bottom at the rear and the front. */
  rh?: number;
  fh?: number;
}

/** Drops a geometry's index, so that it merges with the others. */
const plain = (g: BufferGeometry) => {
  if (!g.index) return g;
  const flat = g.toNonIndexed();
  g.dispose();
  return flat;
};

/** Narrows and lowers a geometry spanning x0…x1 and z0 up, as `taper` says. */
function shape(g: BufferGeometry, x0: number, x1: number, yc: number, z0: number, taper: Taper) {
  const { rw = 1, fw = 1, rh = 1, fh = 1 } = taper;
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - x0) / (x1 - x0);
    pos.setY(i, yc + (pos.getY(i) - yc) * (rw + (fw - rw) * u));
    pos.setZ(i, z0 + (pos.getZ(i) - z0) * (rh + (fh - rh) * u));
  }
  g.computeVertexNormals();
  return g;
}

/** A box from one corner to the other, tapered along its length; `round` rounds its edges. */
function block([x0, y0, z0]: Point, [x1, y1, z1]: Point, taper: Taper = {}, round = 0): BufferGeometry {
  const [w, d, h] = [x1 - x0, y1 - y0, z1 - z0];
  const g = round > 0 ? new RoundedBoxGeometry(w, d, h, 3, round) : new BoxGeometry(w, d, h);
  // RoundedBoxGeometry has no index: give the others none either, so that they merge.
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  shape(flat, x0, x1, (y0 + y1) / 2, z0, taper);
  if (!round) return flat;
  // Rounded: shaded smoothly across its edges (normals shared where its faces meet).
  flat.deleteAttribute('normal');
  flat.deleteAttribute('uv');
  const smooth = mergeVertices(flat, 1e-4);
  flat.dispose();
  smooth.computeVertexNormals();
  return plain(smooth);
}

/** The same block on the left and on the right of the car (`y0`, `y1`: the left one, y > 0). */
function pair([x0, y0, z0]: Point, [x1, y1, z1]: Point, taper?: Taper, round = 0): BufferGeometry[] {
  return [block([x0, y0, z0], [x1, y1, z1], taper, round), block([x0, -y1, z0], [x1, -y0, z1], taper, round)];
}

/** A wheel's tyre or rim on both sides of the car: a cylinder across it, centred at (x, ±y). */
function wheel(x: number, y: number, radius: number, width: number, segments = 24): BufferGeometry[] {
  return [y, -y].map((side) =>
    plain(new CylinderGeometry(radius, radius, width, segments).translate(x, side, radius)),
  );
}

/** A band around a tyre's outer sidewall on both sides, for its compound's colour. */
function band(x: number, y: number, radius: number, width: number): BufferGeometry[] {
  const out = y + width / 2 + 0.004;
  return [out, -out].map((side) =>
    plain(
      new RingGeometry(radius * 0.72, radius * 0.86, 24)
        .rotateX(side > 0 ? -Math.PI / 2 : Math.PI / 2)
        .translate(x, side, radius),
    ),
  );
}

/** The car's parts, ready to be drawn. */
export function buildCar(): CarParts {
  const tyre = 0.36;
  const front = { x: 1.62, y: 0.78, width: 0.37 };
  const rear = { x: -1.8, y: 0.76, width: 0.45 };

  const body = [
    // The nose: a flattened cone, dipping slightly to its tip.
    plain(
      new CylinderGeometry(0.07, 0.25, 1.6, 20)
        .rotateZ(-Math.PI / 2)
        .scale(1, 1, 0.62)
        .rotateY(0.07)
        .translate(1.98, 0, 0.32),
    ),
    // The monocoque around the driver.
    block([-0.95, -0.41, 0.12], [1.25, 0.41, 0.63], { fw: 0.62, fh: 0.72 }, 0.09),
    // The sidepods, pulled in towards the rear.
    block([-1.65, -0.85, 0.12], [0.42, 0.85, 0.55], { rw: 0.44, rh: 0.52, fh: 0.94 }, 0.13),
    // The engine cover, falling away to the rear wing, and its fin.
    block([-2.2, -0.3, 0.12], [-0.5, 0.3, 0.96], { rw: 0.45, rh: 0.42 }, 0.1),
    block([-2.15, -0.012, 0.45], [-0.85, 0.012, 0.98], { rh: 0.78 }),
    // The airbox above the driver's head.
    block([-0.8, -0.17, 0.58], [-0.4, 0.17, 1.03], { fw: 0.85, fh: 0.92 }, 0.06),
    // The front wing's flaps and endplates.
    block([2.26, -0.93, 0.21], [2.46, 0.93, 0.255]),
    block([2.4, -0.95, 0.15], [2.6, 0.95, 0.19]),
    ...pair([2.36, 0.93, 0.06], [2.93, 0.97, 0.3], { rh: 0.75 }),
    // The rear wing's upper flap and endplates.
    block([-2.74, -0.53, 0.93], [-2.48, 0.53, 0.99]),
    ...pair([-2.88, 0.53, 0.3], [-2.3, 0.565, 1.03], { fh: 0.8 }),
  ];

  const carbon = [
    // The floor, its edges and the diffuser.
    block([-2.05, -0.8, 0.035], [1.45, 0.8, 0.1], { fw: 0.6 }),
    block([-2.45, -0.52, 0.05], [-2.0, 0.52, 0.25], { rh: 1, fh: 0.35 }),
    // The front wing's main plane and the rear wing's, with the beam wing below it and its pillar.
    block([2.5, -0.97, 0.08], [2.94, 0.97, 0.13]),
    block([-2.82, -0.53, 0.81], [-2.4, 0.53, 0.88]),
    block([-2.6, -0.46, 0.42], [-2.42, 0.46, 0.46]),
    block([-2.62, -0.035, 0.3], [-2.52, 0.035, 0.84]),
    // The sidepods' inlets.
    ...pair([0.38, 0.44, 0.22], [0.45, 0.8, 0.5]),
    // The cockpit opening and the halo over it.
    block([-0.6, -0.21, 0.6], [0.28, 0.21, 0.648]),
    plain(
      new TorusGeometry(0.3, 0.034, 8, 28, Math.PI)
        .rotateZ(-Math.PI / 2)
        .scale(1.35, 1, 1)
        .translate(-0.22, 0, 0.84),
    ),
    block([0.14, -0.03, 0.6], [0.24, 0.03, 0.86]),
    // The mirrors.
    ...pair([0.25, 0.42, 0.62], [0.36, 0.56, 0.68]),
    // The suspension arms out to the wheels.
    ...pair([front.x - 0.08, 0.22, 0.3], [front.x + 0.06, front.y - 0.12, 0.33]),
    ...pair([front.x - 0.16, 0.22, 0.42], [front.x - 0.06, front.y - 0.12, 0.45]),
    ...pair([rear.x - 0.06, 0.3, 0.3], [rear.x + 0.1, rear.y - 0.14, 0.33]),
    ...pair([rear.x + 0.02, 0.3, 0.43], [rear.x + 0.14, rear.y - 0.14, 0.46]),
  ];

  const tyres = [...wheel(front.x, front.y, tyre, front.width), ...wheel(rear.x, rear.y, tyre, rear.width)];
  const bands = [...band(front.x, front.y, tyre, front.width), ...band(rear.x, rear.y, tyre, rear.width)];

  const details = [
    // The rims, just proud of the tyres' sidewalls.
    ...wheel(front.x, front.y, 0.2, front.width + 0.012, 16),
    ...wheel(rear.x, rear.y, 0.2, rear.width + 0.012, 16),
    // The driver's helmet.
    plain(new SphereGeometry(0.13, 16, 12).translate(-0.2, 0, 0.72)),
  ];

  const merge = (parts: BufferGeometry[]) => {
    for (const p of parts) if (p.getAttribute('uv')) p.deleteAttribute('uv');
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!merged) throw new Error('car parts do not merge');
    return merged;
  };
  return {
    body: merge(body),
    carbon: merge(carbon),
    tyres: merge(tyres),
    bands: merge(bands),
    details: merge(details),
  };
}
