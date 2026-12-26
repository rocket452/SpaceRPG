import * as THREE from 'three';

export type Vec3Like = { x: number; y: number; z: number };

/** Small noise toolkit for the effect shaders. */
export const NOISE = /* glsl */ `
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm2(vec2 p) { return noise2(p) * 0.55 + noise2(p * 2.1 + 17.0) * 0.3 + noise2(p * 4.3 + 41.0) * 0.15; }
`;

/**
 * Material for glowing effects. Shaders output premultiplied colour: with alpha 0 it is added to the scene,
 * with alpha 1 it covers the scene. Values above 1 feed the bloom.
 */
export function fxMaterial(
  vertexShader: string,
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  extra: Partial<THREE.ShaderMaterialParameters> = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    ...extra,
  });
}

/**
 * Many copies of one shape in a single draw call. Each copy is described by a few vec4 attributes.
 *
 * Use it either way:
 * - begin(), next() per copy, end(): everything is written again each frame.
 * - next() per copy, commit(): written once, the shader ages it and the oldest copy is overwritten when full.
 */
export class InstancePool {
  readonly mesh: THREE.Mesh;
  readonly data: Float32Array;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly stride: number;
  private cursor = 0;
  private pending = 0;

  constructor(
    shape: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly capacity: number,
    attributes: string[],
    renderOrder: number
  ) {
    this.stride = attributes.length * 4;
    this.data = new Float32Array(capacity * this.stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, this.stride);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.index = shape.index;
    Object.entries(shape.attributes).forEach(([name, attribute]) => this.geometry.setAttribute(name, attribute));
    attributes.forEach((name, i) =>
      this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4))
    );
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  begin() {
    this.geometry.instanceCount = 0;
    this.cursor = 0;
  }

  /** Offset in `data` where the next copy goes. */
  next(): number {
    const slot = this.cursor % this.capacity;
    this.cursor++;
    this.pending++;
    return slot * this.stride;
  }

  end() {
    const count = Math.min(this.cursor, this.capacity);
    this.geometry.instanceCount = count;
    this.pending = 0;
    this.mesh.visible = count > 0;
    this.buffer.clearUpdateRanges();
    this.upload(0, count);
  }

  commit() {
    if (this.pending === 0) return;
    // Up to the first wrap, only submit slots that have actually been filled.
    this.geometry.instanceCount = Math.max(this.geometry.instanceCount, Math.min(this.cursor, this.capacity));
    if (this.pending >= this.capacity) {
      this.upload(0, this.capacity);
    } else {
      const last = this.cursor % this.capacity;
      const first = last - this.pending;
      if (first >= 0) {
        this.upload(first, this.pending);
      } else {
        this.upload(first + this.capacity, -first);
        this.upload(0, last);
      }
    }
    this.pending = 0;
    this.cursor %= this.capacity;
  }

  /** Forgets every copy. */
  clear() {
    this.begin();
    this.pending = 0;
    this.buffer.clearUpdateRanges();
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private upload(first: number, count: number) {
    if (count <= 0) return;
    this.buffer.addUpdateRange(first * this.stride, count * this.stride);
    this.buffer.needsUpdate = true;
  }
}

const colours = new Map<string, THREE.Color>();
/** Linear colour for a CSS colour, cached. Do not change the result. */
export function colourOf(css: string): THREE.Color {
  let colour = colours.get(css);
  if (!colour) {
    colour = new THREE.Color(css);
    colours.set(css, colour);
  }
  return colour;
}

export const between = (a: number, b: number) => a + Math.random() * (b - a);
/** Easing step that gives the same result at any frame rate. */
export const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
