// The 3D map's cars as a Mapbox custom layer drawn with three.js, in Mapbox's own WebGL context
// and depth buffer, so they stand on the terrain among its buildings. Moving them sets a handful of
// instance matrices each frame and draws in the same frame: no GeoJSON goes through Mapbox's
// workers (which made the cars lag behind and stutter).

import mapboxgl from 'mapbox-gl';
import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Camera,
  Color,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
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

  private map?: mapboxgl.Map;
  private renderer?: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  /** Metres around the origin (x east, y north, z up) to Mapbox's mercator units. */
  private readonly local: Matrix4;
  private readonly origin: mapboxgl.MercatorCoordinate;
  private readonly metre: number;
  private readonly meshes: InstancedMesh[];
  private readonly body: InstancedMesh;
  private readonly bands: InstancedMesh;
  private readonly shadow: InstancedMesh;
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

    const instanced = (geometry: BufferGeometry, material: Material) => {
      const mesh = new InstancedMesh(geometry, material, MAX_CARS);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    };
    this.shadow = instanced(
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
    // The car's parts (scripts/car-model.mjs), each in its own material, arrive with the model.
    const part = (name: string, material: Material) => {
      const mesh = instanced(new BufferGeometry(), material);
      mesh.name = name;
      return mesh;
    };
    this.body = part('body', new MeshLambertMaterial({ color: '#ffffff' }));
    this.bands = part('bands', new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide }));
    // Painted per car (setColorAt makes the colour buffers).
    this.body.setColorAt(0, this.c.set('#ffffff'));
    this.bands.setColorAt(0, this.c.set('#ffffff'));
    this.meshes = [
      this.shadow,
      this.body,
      this.bands,
      part('carbon', new MeshLambertMaterial({ color: '#1b1c20' })),
      part('tyres', new MeshLambertMaterial({ color: '#141416' })),
      part('details', new MeshLambertMaterial({ color: '#9a9ea6' })),
    ];
    void new GLTFLoader()
      .loadAsync(modelUrl)
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          const mesh = this.meshes.find((m) => m !== this.shadow && m.name === o.name);
          if (mesh && 'geometry' in o && o.geometry instanceof BufferGeometry) {
            mesh.geometry.dispose();
            mesh.geometry = o.geometry;
          }
        });
        this.loaded = true;
        this.map?.triggerRepaint();
      })
      .catch(() => {
        // No model: the map keeps its dots.
      });
    this.sun.position.set(-0.5, -0.8, 1.2);
    this.scene.add(this.hemisphere, this.ambient, this.sun);
    this.setLight('day');
  }

  onAdd(map: mapboxgl.Map, gl: WebGL2RenderingContext): void {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
  }

  onRemove(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      const material = mesh.material as MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
      mesh.dispose();
    }
    this.renderer?.dispose();
    this.renderer = undefined;
    this.map = undefined;
  }

  render(_gl: WebGL2RenderingContext, matrix: number[]): void {
    if (!this.renderer || !this.loaded || !this.body.count) return;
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

  /** Places the cars, `scale` times their real size, and draws them in the map's next frame. */
  setCars(cars: readonly CarPose[], scale: number): void {
    const n = Math.min(cars.length, MAX_CARS);
    const now = performance.now();
    // The terrain loads finer as the map comes closer: ask it again every few seconds.
    if (now - this.heightsAt > 3000) {
      this.heights.clear();
      this.heightsAt = now;
    }
    for (let i = 0; i < n; i++) {
      const car = cars[i]!;
      const m = mapboxgl.MercatorCoordinate.fromLngLat(car.at, 0);
      this.v.set(
        (m.x - this.origin.x) / this.metre,
        -(m.y - this.origin.y) / this.metre,
        this.ground(car.at),
      );
      // The model's nose points east (+x); headings count clockwise from north.
      this.q.setFromAxisAngle(this.up, ((90 - car.heading) * Math.PI) / 180);
      this.s.setScalar(scale);
      this.m.compose(this.v, this.q, this.s);
      for (const mesh of this.meshes) mesh.setMatrixAt(i, this.m);
      this.body.setColorAt(i, this.c.set(car.color));
      this.bands.setColorAt(i, this.c.set(car.tyre));
    }
    for (const mesh of this.meshes) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of [this.body, this.bands]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.map?.triggerRepaint();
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
