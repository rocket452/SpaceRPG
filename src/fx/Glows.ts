import * as THREE from 'three';
import { fxMaterial, InstancePool, NOISE, Vec3Like } from './shared';

const GLOW = { soft: 0, flare: 1, plasma: 2, ring: 3 } as const;
export type GlowStyle = keyof typeof GLOW;

const vertex = /* glsl */ `
attribute vec4 a0; // centre, radius
attribute vec4 a1; // colour, style
attribute vec4 a2; // strength, turn, seed, heat
varying vec2 vUv2;
varying vec4 vColour;
varying vec4 vInfo;
void main() {
  // Pulled towards the camera so that the glow is not cut by the hull it sits on
  vec3 toCamera = normalize(cameraPosition - a0.xyz);
  vec4 view = viewMatrix * vec4(a0.xyz + toCamera * a0.w * 0.35, 1.0);
  float c = cos(a2.y), s = sin(a2.y);
  view.xy += mat2(c, s, -s, c) * position.xy * a0.w;
  vUv2 = position.xy;
  vColour = a1;
  vInfo = a2;
  gl_Position = projectionMatrix * view;
}`;

const fragment = /* glsl */ `
uniform float uTime;
varying vec2 vUv2;
varying vec4 vColour;
varying vec4 vInfo;
${NOISE}
void main() {
  vec2 p = vUv2;
  float r = length(p);
  if (r > 1.0) discard;
  float edge = 1.0 - r;
  int style = int(vColour.a + 0.5);
  vec3 c = vColour.rgb, col;
  float alpha = 0.0;
  if (style == 0) {
    float g = edge * edge * edge;
    col = c * (g * 1.6 + pow(edge, 9.0) * 2.0) + pow(edge, 16.0) * 0.8;
  } else if (style == 1) {
    // Four long points on a hot centre
    vec2 a = abs(p);
    float points = exp(-a.x * 26.0) * exp(-a.y * 3.0) + exp(-a.y * 26.0) * exp(-a.x * 3.0);
    vec2 q = abs(mat2(0.7071, 0.7071, -0.7071, 0.7071) * p);
    float minor = exp(-q.x * 30.0) * exp(-q.y * 8.0) + exp(-q.y * 30.0) * exp(-q.x * 8.0);
    col = (c * (points * 2.6 + minor * 1.2 + pow(edge, 6.0) * 1.7) + (pow(edge, 18.0) * 2.4 + points * points * 1.0)) * edge;
  } else if (style == 2) {
    // Ball of plasma, 0.55 of the quad wide, with a boiling surface and a ragged corona
    float ball = 0.55;
    float t = uTime * 1.6 + vInfo.z * 20.0;
    float inside = smoothstep(ball + 0.03, ball - 0.03, r);
    float z = sqrt(max(ball * ball - r * r, 0.0));
    vec3 n = vec3(p, z) / ball;
    float ca = cos(t), sa = sin(t);
    n = vec3(n.x * ca + n.z * sa, n.y, n.z * ca - n.x * sa);
    float boil = noise3(n * 3.2 + t) * 0.6 + noise3(n * 7.0 - t * 1.4) * 0.4;
    float veins = pow(1.0 - abs(boil * 2.0 - 1.0), 5.0);
    float rim = pow(clamp(r / ball, 0.0, 1.0), 3.0);
    float angle = atan(p.y, p.x);
    float ragged = noise2(vec2(angle * 3.0, t * 2.2)) * 0.5 + noise2(vec2(angle * 9.0, -t * 3.0)) * 0.5;
    float corona = smoothstep(ball + 0.12 + 0.33 * ragged, ball - 0.05, r) * (1.0 - inside);
    vec3 hot = mix(c, vec3(1.0), clamp(0.55 + vInfo.w, 0.0, 1.0));
    col = inside * (c * (0.1 + boil * boil * 1.3 + rim * 1.1) + hot * veins * 1.1)
        + c * corona * 1.3 + c * edge * edge * 0.4;
    alpha = inside * 0.85;
  } else {
    float w = 0.05 + 0.05 * vInfo.w;
    float ring = exp(-pow((r - 0.86) / w, 2.0));
    col = c * (ring * 2.0 + smoothstep(0.2, 0.86, r) * step(r, 0.86) * 0.25);
  }
  gl_FragColor = vec4(col * vInfo.x, alpha * min(vInfo.x, 1.0));
}`;

/** Camera-facing lights: muzzle flares, plasma balls, charge glows. Written again every frame. */
export class Glows {
  readonly pool: InstancePool;

  constructor(time: THREE.IUniform<number>) {
    this.pool = new InstancePool(
      new THREE.PlaneGeometry(2, 2),
      fxMaterial(vertex, fragment, { uTime: time }),
      512,
      ['a0', 'a1', 'a2'],
      21
    );
  }

  add(style: GlowStyle, at: Vec3Like, radius: number, colour: THREE.Color, strength = 1, turn = 0, seed = 0, heat = 0) {
    const d = this.pool.data;
    const i = this.pool.next();
    d[i] = at.x; d[i + 1] = at.y; d[i + 2] = at.z; d[i + 3] = radius;
    d[i + 4] = colour.r; d[i + 5] = colour.g; d[i + 6] = colour.b; d[i + 7] = GLOW[style];
    d[i + 8] = strength; d[i + 9] = turn; d[i + 10] = seed; d[i + 11] = heat;
  }
}
