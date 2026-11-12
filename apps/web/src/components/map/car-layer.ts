// The 3D map's cars as a Mapbox custom layer drawn with three.js, in Mapbox's own WebGL context
// and depth buffer, so they stand on the terrain among its buildings. Moving them sets a handful of
// instance matrices each frame and draws in the same frame: no GeoJSON goes through Mapbox's
// workers (which made the cars lag behind and stutter). The car the camera rides with is drawn on
// its own, with its front wheels and steering wheel turning as the car steers.

import mapboxgl from 'mapbox-gl';
import type { Object3D, MeshStandardMaterial } from 'three';
import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Camera,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * A car to draw: where it is, which way it points (degrees from north), its team's colour and its
 * tyres' (the compound's).
 */
export interface CarPose {
  at: [number, number];
  heading: number;
  color: string;
  tyre: string;
}

export type CarLight = 'day' | 'dawn' | 'dusk' | 'night';

/** The car the camera rides with: also how far its front wheels are turned (radians, left +). */
export interface HeroPose extends CarPose {
  steer: number;
  /** Its own size, in place of the field's. */
  scale?: number;
}

/** How far the steering wheel turns for each degree the front wheels do. */
const STEERING_RATIO = 9;

/** Where the T-cam sits on the car (metres ahead of the axles' middle, and up), until it loads. */
const TCAM = { x: -0.18, z: 1.16 };

/** The most cars one layer draws. */
const MAX_CARS = 32;

/** Light by time of day: the sky's (hemisphere), and the sun's, colour and strength. */
const LIGHTS: Record<
  CarLight,
  { sky: number; ground: number; ambient: number; sun: number; sunColor: string }
> = {
  day: { sky: 1.4, ground: 0.5, ambient: 0.5, sun: 2.4, sunColor: '#fff6e8' },
  dawn: { sky: 1.0, ground: 0.4, ambient: 0.45, sun: 1.6, sunColor: '#ffc89a' },
  dusk: { sky: 0.9, ground: 0.35, ambient: 0.45, sun: 1.4, sunColor: '#ffb07a' },
  night: { sky: 0.55, ground: 0.2, ambient: 0.55, sun: 0.5, sunColor: '#9fb4ff' },
};

/** A soft dark ellipse for the shadow under each car. */
function shadowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

export class CarLayer implements mapboxgl.CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;
  readonly slot = 'top';

  /** Where the T-cam sits on the car, for the onboard camera. */
  tcam = { ...TCAM };

  private map?: mapboxgl.Map;
  private renderer?: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  /** Metres around the origin (x east, y north, z up) to Mapbox's mercator units. */
  private readonly local: Matrix4;
  private readonly origin: mapboxgl.MercatorCoordinate;
  private readonly metre: number;
  /** The field: one instanced mesh per part, the shadow first. */
  private readonly meshes: InstancedMesh[] = [];
  private readonly shadow: InstancedMesh;
  /** The parts painted per car, in the team's or the tyres' colour. */
  private readonly painted: { mesh: InstancedMesh; colour: 'color' | 'tyre' }[] = [];
  /** The car the camera rides with, its own parts in materials of its own. */
  private readonly hero = new Group();
  private readonly heroBody = new MeshLambertMaterial({ color: '#ffffff' });
  private readonly heroBands = new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide });
  private readonly steered: Object3D[] = [];
  private steeringWheel?: Object3D;
  private readonly materials: Record<string, Material> = {
    body: new MeshLambertMaterial({ color: '#ffffff' }),
    bands: new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide }),
    carbon: new MeshLambertMaterial({ color: '#1b1c20' }),
    tyres: new MeshLambertMaterial({ color: '#141416' }),
    details: new MeshLambertMaterial({ color: '#9a9ea6' }),
  };
  private readonly hemisphere = new HemisphereLight('#dfe9ff', '#3a3a3a', 1);
  private readonly ambient = new AmbientLight('#ffffff', 0.5);
  private readonly sun = new DirectionalLight('#ffffff', 2);
  /** Ground heights by place, asked of the terrain only now and then (see `ground`). */
  private heights = new Map<string, number>();
  private heightsAt = 0;
  // Scratch objects, reused every frame.
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly s = new Vector3();
  private readonly up = new Vector3(0, 0, 1);
  private readonly c = new Color();

  /** The car model has arrived: until then there is nothing to draw. */
  private loaded = false;

  constructor(id: string, origin: [number, number], modelUrl: string) {
    this.id = id;
    this.origin = mapboxgl.MercatorCoordinate.fromLngLat(origin, 0);
    this.metre = this.origin.meterInMercatorCoordinateUnits();
    // Mercator's y runs south: north is its minus y.
    this.local = new Matrix4()
      .makeTranslation(this.origin.x, this.origin.y, 0)
      .scale(new Vector3(this.metre, -this.metre, this.metre));

    this.shadow = this.instanced(
      new PlaneGeometry(6.4, 2.7).translate(-0.05, 0, 0.04),
      new MeshBasicMaterial({
        map: shadowTexture(),
        color: '#000000',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    const heroShadow = new Mesh(this.shadow.geometry, this.shadow.material);
    this.hero.add(heroShadow);
    this.hero.visible = false;
    this.scene.add(this.hero);
    void new GLTFLoader()
      .loadAsync(modelUrl)
      .then((gltf) => this.build(gltf.scene))
      .catch(() => {
        // No model: the map keeps its dots.
      });
    this.sun.position.set(-0.5, -0.8, 1.2);
    this.scene.add(this.hemisphere, this.ambient, this.sun);
    this.setLight('day');
  }

  private instanced(geometry: BufferGeometry, material: Material): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, MAX_CARS);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }

  /**
   * The model's parts (scripts/car-model.mjs): each part's mesh is placed by its node, at the point
   * it turns about (the front wheels' parts, the steering wheel), and named for its material.
   */
  private build(model: Object3D): void {
    model.updateMatrixWorld(true);
    // The steering wheel keeps the model's own materials, and only the ridden car has one: from
    // outside it hides in the cockpit.
    const wheel = model.getObjectByName('steering');
    if (wheel) {
      wheel.removeFromParent();
      wheel.traverse((o) => {
        if (o instanceof Mesh) o.frustumCulled = false;
      });
      this.hero.add(wheel);
      this.steeringWheel = wheel;
    }
    const parts: { name: string; kind: string; geometry: BufferGeometry; at: Vector3 }[] = [];
    model.traverse((o) => {
      if (o.name === 'tcam') this.tcam = { x: o.position.x, z: o.position.z };
      if (!(o instanceof Mesh) || !(o.geometry instanceof BufferGeometry)) return;
      parts.push({ name: o.name, kind: o.name.split('-')[0]!, geometry: o.geometry, at: o.position.clone() });
    });
    // Front wheels, by side: their tyre, rim and band turn together.
    const wheels = new Map<string, Group>();
    for (const part of parts) {
      const material = this.materials[part.kind];
      if (!material) continue;
      // The field: every part where it sits on the car.
      const placed = part.geometry.clone().translate(part.at.x, part.at.y, part.at.z);
      const mesh = this.instanced(placed, material);
      if (part.kind === 'body') this.painted.push({ mesh, colour: 'color' });
      if (part.kind === 'bands') this.painted.push({ mesh, colour: 'tyre' });
      // Painted per car: setColorAt makes the colour buffer.
      if (part.kind === 'body' || part.kind === 'bands') mesh.setColorAt(0, this.c.set('#ffffff'));
      // The ridden car: about its pivots.
      const heroMaterial =
        part.kind === 'body' ? this.heroBody : part.kind === 'bands' ? this.heroBands : material;
      const heroMesh = new Mesh(part.geometry, heroMaterial);
      heroMesh.frustumCulled = false;
      const side = part.name.split('-')[1];
      if (side) {
        let wheel = wheels.get(side);
        if (!wheel) {
          wheel = new Group();
          wheel.position.copy(part.at);
          wheels.set(side, wheel);
          this.steered.push(wheel);
          this.hero.add(wheel);
        }
        wheel.add(heroMesh);
      } else {
        heroMesh.position.copy(part.at);
        this.hero.add(heroMesh);
      }
    }
    this.loaded = true;
    this.map?.triggerRepaint();
  }

  onAdd(map: mapboxgl.Map, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
  }

  onRemove(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    const shadow = this.shadow.material as MeshBasicMaterial;
    shadow.map?.dispose();
    shadow.dispose();
    for (const material of [...Object.values(this.materials), this.heroBody, this.heroBands])
      material.dispose();
    this.steeringWheel?.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const material of [o.material].flat() as MeshStandardMaterial[]) {
        material.map?.dispose();
        material.dispose();
      }
    });
    this.renderer?.dispose();
    this.renderer = undefined;
    this.map = undefined;
  }

  render(_gl: WebGL2RenderingContext, matrix: number[]): void {
    if (!this.renderer || !this.loaded || (!this.shadow.count && !this.hero.visible)) return;
    this.camera.projectionMatrix.fromArray(matrix).multiply(this.local);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }

  /** The light, by the map's time of day. */
  setLight(light: CarLight): void {
    const l = LIGHTS[light];
    this.hemisphere.intensity = l.sky;
    this.hemisphere.groundColor.set('#3a3a3a').multiplyScalar(l.ground / 0.5);
    this.ambient.intensity = l.ambient;
    this.sun.intensity = l.sun;
    this.sun.color.set(l.sunColor);
    this.map?.triggerRepaint();
  }

  /**
   * Places the cars, `scale` times their real size, and draws them in the map's next frame; `hero`
   * (not among `cars`) is the car the camera rides with, drawn with its wheels steering.
   */
  setCars(cars: readonly CarPose[], scale: number, hero?: HeroPose): void {
    const n = Math.min(cars.length, MAX_CARS);
    const now = performance.now();
    // The terrain loads finer as the map comes closer: ask it again every few seconds.
    if (now - this.heightsAt > 3000) {
      this.heights.clear();
      this.heightsAt = now;
    }
    for (let i = 0; i < n; i++) {
      const car = cars[i]!;
      this.pose(car, scale);
      for (const mesh of this.meshes) mesh.setMatrixAt(i, this.m);
      for (const { mesh, colour } of this.painted) mesh.setColorAt(i, this.c.set(car[colour]));
    }
    for (const mesh of this.meshes) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { mesh } of this.painted) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.hero.visible = Boolean(hero);
    if (hero) {
      this.pose(hero, hero.scale ?? scale);
      this.m.decompose(this.hero.position, this.hero.quaternion, this.hero.scale);
      this.heroBody.color.set(hero.color);
      this.heroBands.color.set(hero.tyre);
      for (const wheel of this.steered) wheel.rotation.z = hero.steer;
      // The steering wheel turns about its column, the car's length: turning left is anticlockwise
      // seen from the driver, a negative turn about +x.
      if (this.steeringWheel) this.steeringWheel.rotation.x = -hero.steer * STEERING_RATIO;
    }
    this.map?.triggerRepaint();
  }

  /** A car's place on the map, as a matrix in `m`. */
  private pose(car: CarPose, scale: number): void {
    const m = mapboxgl.MercatorCoordinate.fromLngLat(car.at, 0);
    this.v.set((m.x - this.origin.x) / this.metre, -(m.y - this.origin.y) / this.metre, this.ground(car.at));
    // The model's nose points east (+x); headings count clockwise from north.
    this.q.setFromAxisAngle(this.up, ((90 - car.heading) * Math.PI) / 180);
    this.s.setScalar(scale);
    this.m.compose(this.v, this.q, this.s);
  }

  /** Forgets the ground's heights: the terrain was turned on or off. */
  resetGround(): void {
    this.heights.clear();
  }

  /** The ground's height at a place, in metres (as the map draws it, exaggerated). */
  private ground(at: [number, number]): number {
    const key = `${at[0].toFixed(5)},${at[1].toFixed(5)}`;
    let h = this.heights.get(key);
    if (h === undefined) {
      const found = this.map?.queryTerrainElevation(at);
      h = found ?? 0;
      if (found != null) this.heights.set(key, h);
    }
    return h;
  }
}
