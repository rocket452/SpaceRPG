import * as THREE from 'three';
import { between, fxMaterial, InstancePool, NOISE, Vec3Like } from './shared';

const KIND = { spark: 0, ember: 1, plate: 2, cross: 3 } as const;

/** Position of a thrown piece after `age` seconds of slowing down. */
const FLIGHT = /* glsl */ `
vec3 flown(vec3 from, vec3 velocity, float drag, float age) {
  return from + velocity * (1.0 - exp(-drag * age)) / drag;
}
mat3 tumble(float seed, float angle) {
  vec3 k = normalize(vec3(sin(seed * 91.0), cos(seed * 57.0), sin(seed * 33.0 + 1.0)) + 0.001);
  float c = cos(angle), s = sin(angle);
  mat3 skew = mat3(0.0, k.z, -k.y, -k.z, 0.0, k.x, k.y, -k.x, 0.0);
  return mat3(c) + (1.0 - c) * outerProduct(k, k) + s * skew;
}`;

const particleVertex = /* glsl */ `
uniform float uTime;
attribute vec4 a0; // start, time of birth
attribute vec4 a1; // velocity, life
attribute vec4 a2; // colour, kind
attribute vec4 a3; // size, drag, seed, brightness
varying vec2 vAt;
varying vec4 vColour;
varying vec3 vInfo; // life used up 0-1, seed, brightness
${FLIGHT}
void main() {
  float age = uTime - a0.w, f = age / max(a1.w, 0.001);
  vAt = position.xy;
  vColour = a2;
  vInfo = vec3(f, a3.z, a3.w);
  if (age < 0.0 || f >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = flown(a0.xyz, a1.xyz, a3.y, age);
  vec3 speed = a1.xyz * exp(-a3.y * age);
  float size = a3.x;
  int kind = int(a2.w + 0.5);
  if (kind == 0) {
    float fast = length(speed);
    vec3 along = fast > 0.01 ? speed / fast : vec3(0.0, 1.0, 0.0);
    vec3 across = normalize(cross(along, cameraPosition - p) + vec3(1e-5));
    p += along * position.y * (size + fast * 0.045) + across * position.x * size * (1.0 - f * 0.6);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  } else if (kind == 2) {
    p += tumble(a3.z, age * (4.0 + a3.z * 7.0) + a3.z * 6.0) * vec3(position.xy * size, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  } else {
    vec4 view = viewMatrix * vec4(p, 1.0);
    view.xy += position.xy * size * (kind == 1 ? 1.0 - f * 0.55 : 1.0);
    gl_Position = projectionMatrix * view;
  }
}`;

const particleFragment = /* glsl */ `
varying vec2 vAt;
varying vec4 vColour;
varying vec3 vInfo;
float hexagon(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
void main() {
  float f = vInfo.x, left = 1.0 - f, light = vInfo.z;
  vec3 c = vColour.rgb, col;
  int kind = int(vColour.a + 0.5);
  if (kind == 0) {
    float across = 1.0 - abs(vAt.x), along = 1.0 - abs(vAt.y);
    float body = across * across * smoothstep(0.0, 0.5, along);
    col = (c * 2.2 + smoothstep(0.55, 1.0, across) * left * left * 2.6) * body * smoothstep(0.0, 0.35, left);
  } else if (kind == 1) {
    float r = length(vAt);
    if (r > 1.0) discard;
    float twinkle = 0.7 + 0.3 * sin(f * 60.0 + vInfo.y * 40.0);
    col = (c * pow(1.0 - r, 3.0) * 2.0 + pow(1.0 - r, 10.0) * 2.5) * left * twinkle;
  } else if (kind == 2) {
    float h = hexagon(vAt);
    if (h > 0.9) discard;
    float rim = smoothstep(0.62, 0.86, h);
    col = c * (0.35 + rim * 2.0) * left + rim * left * left * left * 1.5;
  } else {
    vec2 a = abs(vAt);
    float cross_ = max(step(a.x, 0.24) * step(a.y, 0.8), step(a.y, 0.24) * step(a.x, 0.8));
    float glow = pow(max(1.0 - length(vAt), 0.0), 2.0);
    col = (c * (cross_ * 2.0 + glow * 0.6) + cross_ * 0.4) * smoothstep(0.0, 0.15, f) * smoothstep(0.0, 0.5, left);
  }
  gl_FragColor = vec4(col * light, 0.0);
}`;

const fireVertex = /* glsl */ `
uniform float uTime;
attribute vec4 a0; // start, time of birth
attribute vec4 a1; // velocity, life
attribute vec4 a2; // colour, how much of its life it burns
attribute vec4 a3; // size, seed, growth, unused
varying vec3 vWorld;
varying vec3 vShape;
varying vec4 vColour;
varying vec2 vInfo;
${NOISE}
${FLIGHT}
void main() {
  float age = uTime - a0.w, f = age / max(a1.w, 0.001);
  vColour = a2;
  vInfo = vec2(f, a3.y);
  if (age < 0.0 || f >= 1.0) { vWorld = vShape = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float grow = 1.0 - exp(-f * a3.z);
  vec3 q = tumble(a3.y, a3.y * 6.3 + age * 0.9) * position;
  float lumps = noise3(q * 1.7 + a3.y * 40.0 + f * 1.6);
  vShape = q;
  vWorld = flown(a0.xyz, a1.xyz, 2.4, age) + q * a3.x * grow * (0.62 + lumps * 0.75);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const fireFragment = /* glsl */ `
varying vec3 vWorld;
varying vec3 vShape;
varying vec4 vColour;
varying vec2 vInfo;
${NOISE}
void main() {
  float f = vInfo.x;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));   // one flat colour per face
  vec3 eye = normalize(cameraPosition - vWorld);
  if (dot(n, eye) < 0.0) n = -n;
  float patchy = noise3(vShape * 2.6 + vInfo.y * 23.0);
  // Burns away from the thin spots
  if (patchy < smoothstep(0.5, 1.0, f) * 0.95) discard;
  float heat = clamp((1.0 - f / max(vColour.a, 0.01)) * 1.25 + (patchy - 0.5) * 0.9 + (dot(n, eye) - 0.6) * 0.7, 0.0, 1.5);
  vec3 c = vColour.rgb;
  float day = 0.35 + 0.65 * max(dot(n, normalize(vec3(0.5, 0.75, 0.5))), 0.0);
  vec3 smoke = (vec3(0.035, 0.035, 0.05) + c * 0.035) * day;
  vec3 col = mix(smoke, c * 0.55, smoothstep(0.0, 0.3, heat));
  col = mix(col, c * 1.25, smoothstep(0.25, 0.65, heat));
  col = mix(col, mix(c, c.r > c.b ? vec3(1.0, 0.72, 0.22) : vec3(0.6, 0.95, 1.0), 0.75) * 1.7, smoothstep(0.65, 1.05, heat));
  col = mix(col, vec3(2.8, 2.6, 2.2), smoothstep(1.15, 1.45, heat));
  gl_FragColor = vec4(col, 1.0);
}`;

const debrisVertex = /* glsl */ `
uniform float uTime;
attribute vec4 a0; // start, time of birth
attribute vec4 a1; // velocity, life
attribute vec4 a2; // colour, seed
attribute vec4 a3; // size on each axis, spin
varying vec3 vWorld;
varying vec4 vColour;
varying float vLife;
${FLIGHT}
void main() {
  float age = uTime - a0.w, f = age / max(a1.w, 0.001);
  vColour = a2;
  vLife = f;
  if (age < 0.0 || f >= 1.0) { vWorld = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 q = tumble(a2.w, age * a3.w + a2.w * 6.0) * (position * a3.xyz) * smoothstep(1.0, 0.75, f);
  vWorld = flown(a0.xyz, a1.xyz, 0.7, age) + q;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const debrisFragment = /* glsl */ `
varying vec3 vWorld;
varying vec4 vColour;
varying float vLife;
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, cameraPosition - vWorld) < 0.0) n = -n;
  float day = 0.18 + 0.75 * max(dot(n, normalize(vec3(0.5, 0.75, 0.5))), 0.0);
  float glow = exp(-vLife * 7.0);
  gl_FragColor = vec4(vColour.rgb * day + vec3(2.4, 0.9, 0.25) * glow * (0.4 + 0.6 * fract(vColour.a * 7.7 + n.x)), 1.0);
}`;

const ringVertex = /* glsl */ `
uniform float uTime;
attribute vec4 a0; // centre, time of birth
attribute vec4 a1; // direction it faces, life
attribute vec4 a2; // colour, brightness
attribute vec4 a3; // start radius, end radius, thickness, 1 for a honeycomb wave
varying vec2 vAt;
varying float vRadius;
varying vec4 vColour;
varying vec3 vInfo;
void main() {
  float age = uTime - a0.w, f = age / max(a1.w, 0.001);
  vColour = a2;
  vInfo = vec3(f, a3.z, a3.w);
  vRadius = mix(a3.x, a3.y, 1.0 - pow(1.0 - clamp(f, 0.0, 1.0), 2.6));
  float reach = vRadius + a3.z;
  vAt = position.xy * reach;
  if (age < 0.0 || f >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 n = normalize(a1.xyz);
  vec3 u = normalize(abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), n));
  vec3 p = a0.xyz + (u * position.x + cross(n, u) * position.y) * reach;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const ringFragment = /* glsl */ `
varying vec2 vAt;
varying float vRadius;
varying vec4 vColour;
varying vec3 vInfo;
${NOISE}
float cells(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 h = vec4(floor(p / s) + 0.5, floor((p - s * 0.5) / s) + 1.0);
  vec4 d = vec4(p - (h.xy - 0.0) * s, p - (h.zw - 0.0) * s);
  vec2 q = abs(dot(d.xy, d.xy) < dot(d.zw, d.zw) ? d.xy : d.zw);
  return max(dot(q, s * 0.5), q.x) * 2.0;
}
void main() {
  float r = length(vAt), f = vInfo.x, w = vInfo.y;
  float inside = vRadius - r;                         // distance behind the front
  if (inside < -w) discard;
  float front = exp(-pow(inside / (w * 0.28), 2.0));
  float wake = inside > 0.0 ? exp(-inside / (w * 1.4)) : 0.0;
  float angle = atan(vAt.y, vAt.x);
  float torn = 0.55 + 0.9 * noise2(vec2(angle * 5.0, vRadius * 0.12)) * noise2(vec2(angle * 13.0, 3.0));
  vec3 c = vColour.rgb;
  float left = 1.0 - f;
  vec3 col = c * (front * 1.7 + wake * 0.4 * torn) + front * left * left * 0.6;
  if (vInfo.z > 0.5) {
    float comb = smoothstep(0.84, 0.96, cells(vAt / 1.9));
    float band = inside > 0.0 ? exp(-inside / (w * 4.0)) : 0.0;
    col = c * (front * 1.8 + comb * band * 1.5 + band * 0.12) + front * 0.5;
  }
  gl_FragColor = vec4(col * vColour.a * left * smoothstep(0.0, 0.3, left), 0.0);
}`;

const shape = (geometry: THREE.BufferGeometry) => {
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  return geometry;
};

/** Everything that is thrown out and forgotten. The graphics card moves and fades the pieces. */
export class Particles {
  private readonly specks: InstancePool;
  private readonly fires: InstancePool;
  private readonly chunks: InstancePool;
  private readonly rings: InstancePool;
  private readonly liveUntil = new Map<InstancePool, number>();

  constructor(private readonly time: THREE.IUniform<number>) {
    const uniforms = { uTime: time };
    const names = ['a0', 'a1', 'a2', 'a3'];
    const solid = { depthWrite: true };
    this.specks = new InstancePool(new THREE.PlaneGeometry(2, 2), fxMaterial(particleVertex, particleFragment, uniforms), 2600, names, 22);
    this.fires = new InstancePool(shape(new THREE.IcosahedronGeometry(1, 2)), fxMaterial(fireVertex, fireFragment, uniforms, solid), 160, names, 8);
    this.chunks = new InstancePool(shape(new THREE.IcosahedronGeometry(1, 0)), fxMaterial(debrisVertex, debrisFragment, uniforms, solid), 260, names, 7);
    this.rings = new InstancePool(new THREE.PlaneGeometry(2, 2), fxMaterial(ringVertex, ringFragment, uniforms), 64, names, 19);
  }

  get meshes() {
    return this.pools.map((pool) => pool.mesh);
  }

  private get pools() {
    return [this.specks, this.fires, this.chunks, this.rings];
  }

  /** `drag` is how fast the piece slows down, `delay` how long until it appears. */
  speck(
    kind: keyof typeof KIND,
    at: Vec3Like,
    vx: number,
    vy: number,
    vz: number,
    colour: THREE.Color,
    size: number,
    life: number,
    drag = 2,
    brightness = 1,
    delay = 0
  ) {
    const d = this.specks.data;
    const i = this.start(this.specks, at, vx, vy, vz, life, delay);
    d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = KIND[kind];
    d[i + 12] = size; d[i + 13] = drag; d[i + 14] = Math.random(); d[i + 15] = brightness;
  }

  /** Low-poly ball of fire that cools to smoke. `burn` is the share of its life that it glows. */
  fire(at: Vec3Like, vx: number, vy: number, vz: number, colour: THREE.Color, size: number, life: number, burn = 0.6, delay = 0) {
    const d = this.fires.data;
    const i = this.start(this.fires, at, vx, vy, vz, life, delay);
    d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = burn;
    d[i + 12] = size; d[i + 13] = Math.random(); d[i + 14] = 7; d[i + 15] = 0;
  }

  /** Tumbling piece of hull or rock. */
  chunk(at: Vec3Like, vx: number, vy: number, vz: number, colour: THREE.Color, size: number, life: number, delay = 0) {
    const d = this.chunks.data;
    const i = this.start(this.chunks, at, vx, vy, vz, life, delay);
    d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = Math.random();
    d[i + 12] = size * between(0.5, 1.3); d[i + 13] = size * between(0.15, 0.5); d[i + 14] = size * between(0.5, 1.1);
    d[i + 15] = between(2, 9);
  }

  /** Expanding ring that faces along (nx, ny, nz). */
  ring(
    at: Vec3Like,
    nx: number,
    ny: number,
    nz: number,
    colour: THREE.Color,
    from: number,
    to: number,
    thickness: number,
    life: number,
    brightness = 1,
    honeycomb = false,
    delay = 0
  ) {
    const d = this.rings.data;
    const i = this.start(this.rings, at, nx, ny, nz, life, delay);
    d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = brightness;
    d[i + 12] = from; d[i + 13] = to; d[i + 14] = thickness; d[i + 15] = honeycomb ? 1 : 0;
  }

  /** Sends new pieces to the graphics card and skips pools with nothing left in them. */
  flush() {
    this.pools.forEach((pool) => {
      pool.commit();
      pool.mesh.visible = (this.liveUntil.get(pool) ?? 0) > this.time.value;
      if (!pool.mesh.visible) pool.begin(); // reuse the first slots once all pieces have faded
    });
  }

  clear() {
    this.pools.forEach((pool) => pool.clear());
    this.liveUntil.clear();
  }

  dispose() {
    this.pools.forEach((pool) => pool.dispose());
  }

  private start(pool: InstancePool, at: Vec3Like, x: number, y: number, z: number, life: number, delay: number): number {
    const d = pool.data;
    const i = pool.next();
    const birth = this.time.value + delay;
    d[i] = at.x; d[i + 1] = at.y; d[i + 2] = at.z; d[i + 3] = birth;
    d[i + 4] = x; d[i + 5] = y; d[i + 6] = z; d[i + 7] = life;
    this.liveUntil.set(pool, Math.max(this.liveUntil.get(pool) ?? 0, birth + life));
    return i;
  }
}
