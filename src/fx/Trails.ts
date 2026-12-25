import * as THREE from 'three';
import { fxMaterial, Vec3Like } from './shared';

const TRAILS = 48;
const POINTS = 26;
const LIFE = 1.7;
const SAMPLE = LIFE / (POINTS - 2);
const STRIDE = 12;

const vertex = /* glsl */ `
attribute vec4 a0; // point, half width with the sign of the side
attribute vec4 a1; // direction of travel, brightness
attribute vec4 a2; // colour, share of life left
varying float vSide;
varying vec4 vColour;
varying float vLight;
void main() {
  vec3 across = normalize(cross(a1.xyz, cameraPosition - a0.xyz) + vec3(1e-5));
  vSide = sign(a0.w);
  vColour = a2;
  vLight = a1.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(a0.xyz + across * a0.w, 1.0);
}`;

const fragment = /* glsl */ `
varying float vSide;
varying vec4 vColour;
varying float vLight;
void main() {
  float across = 1.0 - abs(vSide);
  float left = vColour.a;
  gl_FragColor = vec4((vColour.rgb * across * across + pow(across, 6.0) * left * 0.35) * vLight * left * left, 0.0);
}`;

interface Trail {
  points: { x: number; y: number; z: number; light: number; age: number }[];
  colour: THREE.Color;
  width: number;
  sinceSample: number;
  fed: boolean;
}

/** Light that engines leave behind, bending with the ship's path. */
export class Trails {
  readonly mesh: THREE.Mesh;
  private readonly data = new Float32Array(TRAILS * POINTS * 2 * STRIDE);
  private readonly buffer = new THREE.InterleavedBuffer(this.data, STRIDE);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly trails = new Map<string, Trail>();

  constructor() {
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['a0', 'a1', 'a2'].forEach((name, i) =>
      this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4))
    );
    const index: number[] = [];
    for (let t = 0; t < TRAILS; t++) {
      for (let p = 0; p < POINTS - 1; p++) {
        const v = (t * POINTS + p) * 2;
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
      }
    }
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, fxMaterial(vertex, fragment, {}));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 17;
  }

  /** Call every frame for each engine that is running. */
  feed(id: string, at: Vec3Like, colour: THREE.Color, width: number, light: number, dt: number) {
    let trail = this.trails.get(id);
    if (!trail) {
      if (this.trails.size >= TRAILS) return;
      trail = { points: [], colour, width, sinceSample: 0, fed: true };
      this.trails.set(id, trail);
    }
    trail.fed = true;
    const head = trail.points[0];
    if (head && Math.hypot(head.x - at.x, head.z - at.z) > 14) trail.points = []; // the ship was moved, not flown
    trail.sinceSample += dt;
    if (trail.points.length < 2 || trail.sinceSample >= SAMPLE) {
      trail.sinceSample = 0;
      trail.points.unshift({ x: at.x, y: at.y, z: at.z, light, age: 0 });
      if (trail.points.length > POINTS) trail.points.pop();
    } else {
      Object.assign(trail.points[0], { x: at.x, y: at.y, z: at.z, light, age: 0 });
    }
  }

  update(dt: number) {
    let slot = 0;
    this.trails.forEach((trail, id) => {
      trail.points.forEach((point) => (point.age += dt));
      while (trail.points.length && trail.points[trail.points.length - 1].age > LIFE) trail.points.pop();
      if (!trail.fed && trail.points.length < 2) {
        this.trails.delete(id);
        return;
      }
      trail.fed = false;
      this.write(slot++, trail);
    });
    this.geometry.setDrawRange(0, slot * (POINTS - 1) * 6);
    this.mesh.visible = slot > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, slot * POINTS * 2 * STRIDE);
    this.buffer.needsUpdate = true;
  }

  clear() {
    this.trails.clear();
    this.mesh.visible = false;
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private write(slot: number, trail: Trail) {
    const { points, colour, width } = trail;
    const last = points.length - 1;
    for (let p = 0; p < POINTS; p++) {
      const at = points[Math.min(p, last)];
      const ahead = points[Math.max(0, Math.min(p, last) - 1)];
      const behind = points[Math.min(last, p + 1)];
      const left = Math.max(0, 1 - at.age / LIFE);
      for (let side = 0; side < 2; side++) {
        const i = ((slot * POINTS + p) * 2 + side) * STRIDE;
        const d = this.data;
        d[i] = at.x; d[i + 1] = at.y; d[i + 2] = at.z;
        d[i + 3] = (side ? -1 : 1) * width * (0.35 + 0.65 * left);
        d[i + 4] = ahead.x - behind.x; d[i + 5] = ahead.y - behind.y; d[i + 6] = ahead.z - behind.z;
        d[i + 7] = p > last ? 0 : at.light;
        d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = left;
      }
    }
  }
}
