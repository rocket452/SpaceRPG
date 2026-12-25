import * as THREE from 'three';
import { fxMaterial, InstancePool, NOISE, Vec3Like } from './shared';

/** Looks for a glowing band between two points. The numbers are read by the shader. */
export const RIBBON = {
  phaser: 0,
  disruptor: 1,
  repair: 2,
  shield: 3,
  siphon: 4,
  obliteration: 5,
  bolt: 6,
  flame: 7,
  telegraph: 8,
  arc: 9,
} as const;
export type RibbonStyle = keyof typeof RIBBON;

const vertex = /* glsl */ `
attribute vec4 a0; // from, half width
attribute vec4 a1; // to, style
attribute vec4 a2; // colour, seed
attribute vec4 a3; // reach 0-1, strength, progress 0-1, age
varying vec2 vAt; // distance along in half widths, -1 to 1 across
varying float vLen;
varying float vStyle;
varying vec4 vColour;
varying vec3 vInfo;
void main() {
  vec3 from = a0.xyz;
  vec3 dir = mix(a0.xyz, a1.xyz, a3.x) - from;
  float len = max(length(dir), 0.001);
  dir /= len;
  float w = a0.w;
  float along = mix(-w, len + w, position.y);
  vec3 p = from + dir * along;
  p += normalize(cross(dir, cameraPosition - p) + vec3(1e-5)) * position.x * w;
  vAt = vec2(along / w, position.x);
  vLen = len / w;
  vStyle = a1.w;
  vColour = a2;
  vInfo = a3.yzw;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
uniform float uTime;
varying vec2 vAt;
varying float vLen;
varying float vStyle;
varying vec4 vColour;
varying vec3 vInfo;
${NOISE}
float line(float d, float w) { return exp(-d * d / (w * w)); }
// A jagged thread that jumps to a new shape many times a second
float jag(float s, float scale, float size, float rate) {
  float k = floor(uTime * rate + vColour.a * 31.0) * 7.31;
  return ((noise2(vec2(s * scale, k)) - 0.5) + (noise2(vec2(s * scale * 3.1, k + 9.0)) - 0.5) * 0.45) * size;
}
void main() {
  float s = vAt.x, v = vAt.y, t = uTime;
  float past = max(max(-s, s - vLen), 0.0);
  float r = length(vec2(v, past));
  if (r > 1.0) discard;
  float cap = 1.0 - past;                       // fades threads out beyond both ends
  float halo = pow(1.0 - r, 2.4);
  float f = clamp(s / vLen, 0.0, 1.0);
  float strength = vInfo.x, progress = vInfo.y, age = vInfo.z;
  vec3 c = vColour.rgb, col = vec3(0.0);
  int style = int(vStyle + 0.5);

  if (style == 0) {
    // Phaser: clean core with packets of energy racing along it
    float flow = noise2(vec2(s * 0.5 - t * 34.0, vColour.a * 9.0));
    float core = line(v, 0.11 + 0.05 * flow);
    float packet = pow(0.5 + 0.5 * sin(s * 0.42 - t * 30.0), 6.0);
    col = c * (halo * 0.5 + core * 2.6 + packet * line(v, 0.26) * 2.4) + line(v, 0.05) * (0.8 + packet) * vec3(1.0);
  } else if (style == 1) {
    // Disruptor: two strands wound around a crackling thread
    float wave = sin(s * 0.55 - t * 17.0) * 0.34;
    float strands = line(v - wave, 0.1) + line(v + wave, 0.1);
    float thread = line(v - jag(s, 0.7, 1.1, 26.0), 0.05) * (0.5 + hash1(floor(t * 30.0) + vColour.a));
    col = c * (halo * (0.5 + 0.35 * fbm2(vec2(s * 0.4 - t * 12.0, 3.0))) + strands * 1.9 + thread * 2.6)
        + (strands * 0.15 + thread * 0.6 + line(v, 0.05) * 0.5) * vec3(1.0);
  } else if (style == 2) {
    // Repair: soft light carrying small crosses to the ally
    float cell = 3.2;
    vec2 g = vec2(fract(s / cell - t * 2.6) - 0.5, v / cell) * cell;
    float cross_ = max(step(abs(g.x), 0.13) * step(abs(g.y), 0.42), step(abs(g.y), 0.13) * step(abs(g.x), 0.42));
    float helix = line(v - sin(s * 0.7 - t * 7.0) * 0.6, 0.07) + line(v + sin(s * 0.7 - t * 7.0) * 0.6, 0.07);
    col = c * (halo * 0.6 + helix * 1.3 + cross_ * 2.8) + cross_ * vec3(0.7);
  } else if (style == 3) {
    // Shield transfer: chevrons in a tube of light
    float g = fract((s - abs(v) * 1.6) / 2.6 - t * 3.4);
    float chevron = smoothstep(0.0, 0.12, g) * smoothstep(0.42, 0.2, g) * smoothstep(0.8, 0.45, abs(v));
    float wall = line(abs(v) - 0.72, 0.07);
    col = c * (halo * 0.5 + chevron * 2.2 + wall * 1.3) + chevron * vec3(0.4);
  } else if (style == 4) {
    // Siphon: drops pulled back to the shooter
    float drop = pow(noise2(vec2(s * 0.8 + t * 26.0, vColour.a * 5.0 + floor(v * 2.0))), 5.0);
    col = c * (halo * 0.5 + drop * 5.0 * line(v, 0.5) + line(v - jag(s, 0.4, 0.8, 18.0), 0.06) * 2.0);
  } else if (style == 5) {
    // Obliteration beam: white-hot column in a torn sheath, with lightning around it
    float torn = fbm2(vec2(s * 0.55 - t * 16.0, v * 2.2 + vColour.a));
    float sheath = smoothstep(1.0, 0.15, r + (torn - 0.5) * 0.7);
    float core = smoothstep(0.3 + 0.05 * sin(t * 50.0), 0.08, r);
    float bolts = line(v - jag(s, 0.35, 1.7, 22.0), 0.05) + line(v - jag(s + 40.0, 0.5, 1.5, 29.0), 0.04);
    float rings = pow(0.5 + 0.5 * sin(s * 1.1 - t * 40.0), 8.0) * sheath;
    col = c * (sheath * (0.45 + 1.3 * torn * torn) + rings * 1.1 + bolts * 3.2 + core * 2.0) + (core * 2.4 + bolts * 0.5) * vec3(1.0);
  } else if (style == 6) {
    // Pulse bolt: white head, coloured tail
    float width = mix(0.08, 0.6, pow(f, 0.8));
    float body = line(v, width) * smoothstep(0.0, 0.25, f) * cap;
    col = c * body * mix(0.6, 3.2, f) + line(v, width * 0.45) * pow(f, 3.0) * cap * 2.6 * vec3(1.0);
  } else if (style == 7) {
    // Engine flame: tapers away from the nozzle, with shock diamonds
    float width = 0.62 * pow(1.0 - f, 0.55) * (0.88 + 0.12 * noise2(vec2(s * 1.4 - t * 40.0, vColour.a * 7.0)));
    float body = smoothstep(width, width * 0.15, abs(v)) * smoothstep(1.0, 0.55, f);
    float diamonds = pow(0.5 + 0.5 * sin(s * 2.6 - 1.2), 4.0) * smoothstep(width * 0.7, 0.0, abs(v)) * (1.0 - f);
    float hot = smoothstep(width * 0.55, 0.0, abs(v)) * pow(1.0 - f, 2.2);
    col = (c * (body * 1.7 + diamonds * 1.6) + hot * 1.5 * vec3(1.0)) * step(-0.05, s);
    col += c * pow(1.0 - min(length(vec2(v, s * 0.5)), 1.0), 3.0) * 1.2;
  } else if (style == 8) {
    // Lock-on: two rails closing in on the line as the shot charges
    float gap = mix(0.85, 0.12, progress * progress);
    float rails = line(abs(v) - gap, 0.05);
    float dash = smoothstep(0.35, 0.5, abs(fract(s * 0.16 - t * (1.2 + progress * 3.0)) - 0.5) * 2.0);
    float thin = line(v, 0.04 + 0.05 * progress);
    col = c * (rails * 1.6 + dash * line(v, 0.12) * 1.8 + thin * (0.6 + progress * 2.0) + halo * 0.35 * progress)
        + thin * progress * 0.8 * vec3(1.0);
    col *= 0.75 + 0.25 * sin(t * mix(8.0, 40.0, progress));
  } else {
    // Arc: lightning between two points
    float ends = sin(f * 3.14159);
    float a = line(v - jag(s, 0.45, 1.6, 20.0) * ends, 0.055);
    float b = line(v - jag(s + 77.0, 0.6, 1.8, 25.0) * ends, 0.035) * 0.6;
    col = c * ((a + b) * 2.4 + halo * 0.18) + a * 0.9 * vec3(1.0);
  }
  gl_FragColor = vec4(col * strength * smoothstep(0.0, 0.25, cap), 0.0);
}`;

/** Beams, bolts, flames and lightning. Written again every frame. */
export class Ribbons {
  readonly pool: InstancePool;

  constructor(time: THREE.IUniform<number>) {
    const strip = new THREE.PlaneGeometry(2, 1, 1, 6);
    strip.translate(0, 0.5, 0);
    this.pool = new InstancePool(strip, fxMaterial(vertex, fragment, { uTime: time }), 512, ['a0', 'a1', 'a2', 'a3'], 20);
  }

  /** `progress` is how far a lock-on or a charge has come, `reach` how much of the way the band has grown. */
  add(
    style: RibbonStyle,
    from: Vec3Like,
    to: Vec3Like,
    halfWidth: number,
    colour: THREE.Color,
    strength = 1,
    seed = 0,
    reach = 1,
    progress = 0
  ) {
    const d = this.pool.data;
    const i = this.pool.next();
    d[i] = from.x; d[i + 1] = from.y; d[i + 2] = from.z; d[i + 3] = halfWidth;
    d[i + 4] = to.x; d[i + 5] = to.y; d[i + 6] = to.z; d[i + 7] = RIBBON[style];
    d[i + 8] = colour.r; d[i + 9] = colour.g; d[i + 10] = colour.b; d[i + 11] = seed;
    d[i + 12] = reach; d[i + 13] = strength; d[i + 14] = progress; d[i + 15] = 0;
  }
}
